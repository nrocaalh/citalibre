import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../pages/_worker.js'
import { leerCitaEx, leerHayCita } from '../pages/fuentes.js'
import { provincia } from '../pages/catalogo.js'

const base = 'https://citalibre.test'
const get = (params) => worker.fetch(new Request(base + '/avisos?' + new URLSearchParams(params)))
const rpc = (method, params = {}, id = 1) =>
  worker.fetch(
    new Request(base + '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    }),
  )

// Casos de prueba sin red. No se incluyen en el directorio desplegado.
const hoy = '2026-12-17'
const actual = Date.parse(hoy + 'T12:00:00Z')
function indice({ fecha = hoy, local = '11:35:00', nie = '11:55:30' } = {}) {
  const huellas = {
    count: 2,
    last: hoy + ' 11:50:00',
    offices: {
      'CNP COMISARIA MANRESA, SOLER I MARCH, 5, MANRESA': { count: 1, last: hoy + ' ' + local },
      'CNP COMISARIA RUBI, TERRASSA, 16, RUBI': { count: 1, last: hoy + ' 11:50:00' },
    },
  }
  return JSON.stringify({
    success: true,
    data: {
      updated: fecha,
      hours_tz: { hours: 'UTC', hours_local: 'Europe/Madrid' },
      alerts: {
        barcelona: {
          tramites: {
            huellas,
            nie: { count: 1, last: hoy + ' ' + nie, offices: {} },
            tie: { count: 1, last: hoy + ' 11:59:59', offices: {} },
          },
        },
      },
    },
  })
}
function tabla(hora = '', dia = hoy) {
  return (
    '\uFEFFprovincia,codigo_provincia,tramite,codigo_tramite,ultima_apertura_hora_peninsular,dias_vigilados_90d,franja,pagina,fecha_dato,licencia,fuente\r\n' +
    [
      'Barcelona,8,Asignación de NIE,4031,' + hora,
      'Barcelona,8,Toma de huellas (TIE),4010,',
      'Barcelona,8,Recogida de TIE,4036,',
      'Madrid,28,Asignación de NIE,4031,2026-12-17 12:59',
    ]
      .map(
        (inicio) =>
          inicio +
          ',11,,https://haycita.es/datos,' +
          dia +
          ',CC BY 4.0,HayCita (https://haycita.es/datos)',
      )
      .join('\r\n')
  )
}
function fuentes(t, json = indice(), csv = tabla()) {
  t.mock.method(Date, 'now', () => actual)
  t.mock.method(console, 'warn', () => {})
  const peticiones = []
  t.mock.method(globalThis, 'fetch', async (url, opciones) => {
    peticiones.push(url)
    assert.equal(opciones.redirect, 'manual')
    const esJSON = url === 'https://api.citaex.com/api/availability-index'
    if (!esJSON) assert.equal(url, 'https://haycita.es/disponibilidad.csv')
    const datos = esJSON ? json : csv
    if (datos instanceof Error) throw datos
    if (datos instanceof Response) return datos
    return new Response(datos, {
      headers: { 'Content-Type': esJSON ? 'application/json' : 'text/csv' },
    })
  })
  return peticiones
}

test('Los filtros antiguos, duplicados, localidades ajenas y campos personales se rechazan antes de salir a la red', async (t) => {
  const llamadas = fuentes(t)
  for (const p of [
    { desde: 0 },
    { prueba: '0000000000000000' },
    { provincia: 'Girona' },
    { municipio: 'Madrid' },
    { tramite: 'toString' },
    { dni: 'privado' },
    [
      ['tramite', 'nie'],
      ['tramite', 'huellas'],
    ],
  ]) {
    assert.equal((await get(p)).status, 400)
  }
  for (const args of [
    { tramite: 'nie' },
    { municipio: 'Manresa' },
    { municipio: 'Manresa', tramite: 'nie', nombre: 'privado' },
  ]) {
    const { result } = await (
      await rpc('tools/call', { name: 'consultar_avisos', arguments: args })
    ).json()
    assert.equal(result.isError, true)
    assert.doesNotMatch(JSON.stringify(result), /privado/)
  }
  assert.equal(llamadas.length, 0)
})
test('MCP y REST devuelven el mismo aviso local, con fecha, identificador estable y fuente', async (t) => {
  fuentes(t)
  const args = { municipio: 'Manresa', tramite: 'huellas' }
  const data = await (await get(args)).json()
  assert.equal(data.estado, 'aviso_reciente')
  assert.equal(data.aviso.hora_madrid, '2026-12-17 12:35')
  assert.deepEqual(data.aviso.oficinas, ['Manresa'])
  assert.equal(data.aviso.fuente, 'CitaEx')
  assert.equal(data.disponibilidad_confirmada, false)
  const { result } = await (
    await rpc('tools/call', { name: 'consultar_avisos', arguments: args })
  ).json()
  assert.equal(result.isError, false)
  assert.deepEqual(result.structuredContent, data)
  assert.deepEqual(JSON.parse(result.content[0].text), data)
})
test('Una detección provincial de NIE nunca se atribuye a Manresa', async (t) => {
  fuentes(t)
  const local = await (await get({ municipio: 'Manresa', tramite: 'nie' })).json()
  assert.equal(local.estado, 'sin_desglose')
  assert.equal(local.aviso, null)
  assert.equal(local.ultima_deteccion, null)
  assert.deepEqual(local.contexto_provincial.oficinas, [])
  const region = await (await get({ tramite: 'nie' })).json()
  assert.equal(region.municipio, provincia)
  assert.equal(region.estado, 'aviso_reciente')
  assert.deepEqual(region.aviso.oficinas, [])
})
test('Un histórico de una hora no dispara aviso aunque otra ciudad publique huecos', async (t) => {
  fuentes(t, indice({ local: '11:00:00' }))
  const manresa = await (await get({ municipio: 'Manresa', tramite: 'huellas' })).json()
  assert.equal(manresa.aviso, null)
  assert.equal(manresa.estado, 'sin_avisos_recientes')
  assert.equal(manresa.ultima_deteccion.hora_madrid, '2026-12-17 12:00')
  const otro = await (await get({ municipio: 'Rubi', tramite: 'huellas' })).json()
  assert.deepEqual(otro.aviso.oficinas, ['Rubí'])
  const calle = await (await get({ municipio: 'Terrassa', tramite: 'huellas' })).json()
  assert.equal(calle.aviso, null)
})
test('Recogida no se confunde con un registro genérico TIE ni con otra provincia', async (t) => {
  const urls = fuentes(t)
  const data = await (await get({ tramite: 'recogida' })).json()
  assert.equal(data.aviso, null)
  assert.equal(data.ultima_deteccion, null)
  assert.deepEqual(urls, ['https://haycita.es/disponibilidad.csv'])
})
test('Se elige la última detección disponible y se conserva la atribución', async (t) => {
  fuentes(t, indice(), tabla(hoy + ' 12:59'))
  const data = await (await get({ tramite: 'nie' })).json()
  assert.equal(data.aviso.fuente, 'HayCita')
  assert.equal(data.aviso.detectado_utc, '2026-12-17T11:59:00.000Z')
  assert.match(data.fuentes.find((f) => f.nombre === 'HayCita').atribucion, /CC BY 4.0/)
})
test('Las fechas peninsulares respetan el horario de verano y los dos cambios de hora', () => {
  const hora = (valor) => leerHayCita(tabla(valor)).registros[0].ms
  assert.equal(hora('2026-07-01 11:30'), Date.parse('2026-07-01T09:30Z'))
  assert.equal(hora('2026-10-25 02:30'), Date.parse('2026-10-25T00:30Z'))
  assert.throws(() => hora('2026-03-29 02:30'))
  assert.throws(() => hora('2026-02-31 16:00'))
})
test('Cambios de esquema de las fuentes no producen falsos positivos', () => {
  assert.throws(() => leerCitaEx(indice().replace('UTC', 'EST')))
  assert.throws(() => leerCitaEx(indice({ local: '99:10:00' })))
  assert.throws(() => leerHayCita(tabla().replace('4031', '4010')))
  assert.throws(() => leerHayCita(tabla().replace('CC BY 4.0', 'sin licencia')))
})
test('Fechas futuras o informes desactualizados no anuncian plazas', async (t) => {
  fuentes(t, indice({ nie: '12:00:01' }), tabla('', '2026-12-12'))
  const r = await get({ tramite: 'nie' })
  assert.equal(r.status, 503)
  assert.equal((await r.json()).aviso, null)
})
test('Un fallo parcial se distingue de una caída total y de la ausencia de huecos', async (t) => {
  fuentes(t, new Error('fallo de conexión'))
  const data = await (await get({ tramite: 'nie' })).json()
  assert.equal(data.estado, 'consulta_parcial')
  assert.equal(data.aviso, null)
  const r = await get({ municipio: 'Manresa', tramite: 'huellas' })
  assert.equal(r.status, 503)
  assert.equal((await r.json()).estado, 'fuente_no_disponible')
})
test('Errores de redirección y formato no pasan como ausencia de citas', async (t) => {
  fuentes(t, new Response(null, { status: 302 }), new Response('<html></html>'))
  const { result } = await (
    await rpc('tools/call', {
      name: 'consultar_avisos',
      arguments: { municipio: provincia, tramite: 'nie' },
    })
  ).json()
  assert.equal(result.isError, true)
  assert.equal(result.structuredContent.estado, 'fuente_no_disponible')
  assert.equal(result.structuredContent.aviso, null)
})
test('MCP anuncia la herramienta de solo lectura y limita el origen y los métodos', async (t) => {
  const urls = fuentes(t)
  const init = await (await rpc('initialize', { protocolVersion: '2025-06-18' })).json()
  assert.equal(init.result.protocolVersion, '2025-06-18')
  assert.equal(init.result.serverInfo.name, 'citalibre')
  const tools = (await (await rpc('tools/list')).json()).result.tools
  assert.equal(tools.length, 1)
  assert.equal(tools[0].annotations.readOnlyHint, true)
  assert.deepEqual(tools[0].inputSchema.required, ['municipio', 'tramite'])
  assert.equal((await worker.fetch(new Request(base + '/mcp'))).status, 405)
  assert.equal(
    (
      await worker.fetch(
        new Request(base + '/mcp', { method: 'POST', headers: { Origin: 'https://example.org' } }),
      )
    ).status,
    403,
  )
  assert.equal(urls.length, 0)
})

test('El conector reconoce el último aviso y no repite una detección anterior', async (t) => {
  fuentes(t)
  const args = { municipio: 'Manresa', tramite: 'huellas' }
  const primera = await (await get(args)).json()
  const id = primera.aviso.id
  for (const cursor of [id, 'manresa-huellas-' + (actual - 1000)]) {
    const { result } = await (
      await rpc('tools/call', {
        name: 'consultar_avisos',
        arguments: { ...args, ultimo_aviso: cursor },
      })
    ).json()
    assert.equal(result.structuredContent.aviso, null)
    assert.equal(result.structuredContent.estado, 'sin_novedades')
    assert.equal(result.structuredContent.ultima_deteccion.id, id)
  }
  const nueva = await (
    await get({ ...args, ultimo_aviso: 'manresa-huellas-' + (actual - 3600000) })
  ).json()
  assert.equal(nueva.aviso.id, id)
  for (const cursor of [
    id.replace('manresa', 'vic'),
    id.replace('huellas', 'nie'),
    'inventado',
    123,
  ]) {
    assert.equal((await get({ ...args, ultimo_aviso: cursor })).status, 400)
  }
})

test('OpenAPI publica la misma herramienta de lectura sin transmitir datos a los proveedores', async (t) => {
  const peticiones = fuentes(t)
  const doc = await (await worker.fetch(new Request(base + '/openapi.json'))).json()
  const { result } = await (await rpc('tools/list')).json()
  assert.deepEqual(Object.keys(doc.paths), ['/avisos'])
  assert.deepEqual(Object.keys(doc.paths['/avisos']), ['get'])
  const operacion = doc.paths['/avisos'].get
  assert.equal(operacion.operationId, result.tools[0].name)
  assert.deepEqual(
    operacion.parameters.map((p) => p.name),
    Object.keys(result.tools[0].inputSchema.properties),
  )
  assert.equal(peticiones.length, 0)
})
