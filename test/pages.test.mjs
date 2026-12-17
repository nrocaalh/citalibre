import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../pages/_worker.js'
import { C } from '../pages/catalogo.js'

const base = 'https://citalibre.test'
const sede = 'https://icp.administracionelectronica.gob.es/icpplus/index.html'
const solicitud = 'preparar_solicitud'
const recuento = 'contar_citas_visibles'
const busqueda = 'buscar_cita_automatica'
const rutas = {
  [solicitud]: ['/solicitud', 'get'],
  [recuento]: ['/recuento', 'post'],
  [busqueda]: ['/busqueda', 'get'],
}
const nie = { municipio: 'Manresa', tramite: 'nie' }
const h1 = '29/02/2028 09:00'
const h2 = '29/02/2028 09:10'
const sinCitas = 'No hay citas disponibles'

// Ni las pruebas ni una consulta del conector deben abrir la sesión o llamar a otros servicios.
beforeEach((t) => {
  const salida = t.mock.method(globalThis, 'fetch', () => assert.fail('Llamada de red inesperada'))
  t.after(() => assert.equal(salida.mock.callCount(), 0))
})

const get = (path) => worker.fetch(new Request(base + path))
function post(path, body, headers = {}) {
  const stream = body instanceof ReadableStream
  return worker.fetch(
    new Request(base + path, {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json; charset=utf-8',
        ...headers,
      },
      body: stream || typeof body === 'string' ? body : JSON.stringify(body),
      ...(stream ? { duplex: 'half' } : {}),
    }),
  )
}

async function json(response, status = 200) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('content-type'), /^application\/json/)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  return response.json()
}

async function rpc(method, params = {}, id = 'muse-1') {
  const reply = await json(await post('/mcp', { jsonrpc: '2.0', id, method, params }))
  assert.equal(reply.jsonrpc, '2.0')
  assert.equal(reply.id, id)
  return reply
}

async function call(name, args, isError = false) {
  const { result } = await rpc('tools/call', { name, arguments: args })
  assert.equal(result.isError, isError)
  assert.equal(result.content[0].type, 'text')
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent)
  if (isError) {
    assert.ok(result.structuredContent.error)
    assert.doesNotMatch(JSON.stringify(result), /dato-privado/)
  } else {
    assert.equal(result.structuredContent.reserva_confirmada, false)
    assert.equal(result.structuredContent.total_citas, null)
  }
  return result.structuredContent
}

function desconocido(data) {
  assert.equal(data.estado, 'sin_comprobar')
  assert.equal(data.citas_visibles, null)
  assert.deepEqual(data.horarios, [])
}

test('El conector negocia la versión, acepta la notificación de inicio y responde a ping', async () => {
  for (const protocolVersion of ['2025-03-26', '2025-06-18', '2025-11-25', 'desconocida']) {
    const { result } = await rpc(
      'initialize',
      {
        protocolVersion,
        capabilities: {},
        clientInfo: { name: 'cliente-prueba', version: '1' },
      },
      0,
    )
    assert.equal(
      result.protocolVersion,
      protocolVersion === 'desconocida' ? '2025-11-25' : protocolVersion,
    )
    assert.equal(result.serverInfo.name, 'citalibre')
    assert.ok(result.capabilities.tools)
    assert.match(result.instructions, /datos personales/i)
  }
  const notify = await post('/mcp', {
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  })
  assert.equal(notify.status, 202)
  assert.equal(await notify.text(), '')
  assert.deepEqual((await rpc('ping')).result, {})
})

test('El catálogo MCP anuncia solo acciones de lectura y entradas cerradas', async () => {
  const { tools } = (await rpc('tools/list')).result
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [busqueda, recuento, solicitud])
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true)
    assert.equal(tool.annotations.destructiveHint, false)
    assert.equal(tool.inputSchema.additionalProperties, false)
  }
  const preparar = tools.find((t) => t.name === solicitud).inputSchema
  assert.ok(preparar.required.includes('tramite'))
  assert.ok(preparar.properties.municipio.enum.includes('Manresa'))
  assert.ok(preparar.properties.tramite.enum.includes('nie'))
  const contar = tools.find((t) => t.name === recuento).inputSchema
  assert.deepEqual(Object.keys(contar.properties).sort(), ['horarios', 'lectura', 'mensaje_sede'])
  assert.deepEqual(contar.properties.lectura.enum, ['usuario', 'navegador_muse'])
  assert.equal(contar.properties.lectura.default, 'usuario')
  assert.deepEqual(contar.properties.mensaje_sede.enum, [sinCitas])
  assert.match(h1, new RegExp(contar.properties.horarios.items.pattern))
})

test('La guía de NIE en Manresa enlaza a ICP y deja la disponibilidad sin comprobar', async () => {
  const data = await call(solicitud, nie)
  desconocido(data)
  assert.equal(data.sede_oficial, sede)
  assert.equal(data.enlace_solicitud.split('#')[0], sede)
  assert.deepEqual(C.leer(data.enlace_solicitud), {
    ...nie,
    provincia: 'Barcelona',
    hora: 0,
  })
  assert.equal(data.pantalla, 'provincia')
  assert.equal(data.guia_muse.dominio, new URL(sede).hostname)
  assert.equal(data.guia_muse.accion, 'abrir_o_compartir_enlace')
  assert.match(data.siguiente_paso, /Barcelona/)
  assert.match(data.nombre_tramite, /NIE/)
  for (const link of [data.procedimiento, data.ayuda, ...Object.values(data.documentacion_nie)]) {
    const url = new URL(link)
    assert.equal(url.protocol, 'https:')
    assert.match(url.hostname, /\.(?:gob|policia)\.es$/)
  }
  assert.deepEqual(data, await json(await get('/solicitud?' + new URLSearchParams(nie))))
})

test('El siguiente paso depende de la pantalla y no reinicia la solicitud', async () => {
  for (const [pantalla, indicacion] of [
    ['identificacion', /sede/i],
    ['solicitud', /solicitar cita/i],
    ['oficina', /Manresa/],
    ['confirmar', /confirma/i],
    ['justificante', /justificante/i],
    ['incidencia', /060/],
  ]) {
    const data = await call(solicitud, { ...nie, pantalla })
    desconocido(data)
    assert.equal(data.pantalla, pantalla)
    assert.equal(data.guia_muse.ceder_control, true)
    assert.equal(data.guia_muse.accion, 'guiar_sin_reiniciar')
    assert.match(data.siguiente_paso, indicacion)
  }
  const huellas = await call(solicitud, { tramite: 'huellas' })
  assert.equal(huellas.municipio, 'Toda la provincia de Barcelona')
  assert.equal(C.leer(huellas.enlace_solicitud).municipio, undefined)
  assert.match(huellas.nombre_tramite, /huellas/i)
  assert.equal(huellas.documentacion_nie, undefined)
})

test('Los horarios distintos coinciden en MCP y REST y se atribuyen al usuario', async () => {
  const args = { horarios: [h1, h1, h2, '01/03/2028 09:10'] }
  const data = await call(recuento, args)
  assert.equal(data.estado, 'horarios_visibles')
  assert.equal(data.citas_visibles, 3)
  assert.deepEqual(data.horarios, [h1, h2, '01/03/2028 09:10'])
  assert.equal(data.origen, 'datos_aportados_por_el_usuario')
  assert.equal(data.verificado_por_servidor, false)
  assert.deepEqual(await json(await post('/recuento', args)), data)
  desconocido(await call(recuento, {}))
})

test('El MCP pide a Muse contar con permiso y distingue la lectura de la pantalla compartida', async () => {
  const { guia_muse } = await call(solicitud, { ...nie, pantalla: 'horarios' })
  assert.equal(guia_muse.accion, 'contar_con_permiso')
  assert.match(guia_muse.instrucciones, /contar_citas_visibles/)
  const lectura = 'navegador_muse'
  desconocido(await call(recuento, { lectura }))
  const data = await call(recuento, { lectura, horarios: [h1, h2, h2] })
  assert.equal(data.citas_visibles, 2)
  assert.equal(data.origen, 'pantalla_compartida_con_muse')
  assert.equal(data.verificado_por_servidor, false)
  const cero = await call(recuento, { lectura, mensaje_sede: sinCitas })
  assert.equal(cero.citas_visibles, 0)
  assert.equal(cero.verificado_por_servidor, false)
  await call(recuento, { lectura: 'oficial', horarios: [h1] }, true)
  await call(recuento, { lectura, cookie: 'dato-privado' }, true)
})

test('El resumen para Muse solo contiene horarios válidos de la selección local', async () => {
  const local = C.pegar('CITA 1 ' + h1 + '\nCITA 2 ' + h2 + '\nCITA 3 ' + h2)
  const mensaje = C.paraMuse(local)
  assert.ok(mensaje.includes(h1) && mensaje.includes(h2))
  const data = await call(recuento, {
    lectura: 'usuario',
    horarios: local.horarios,
  })
  assert.equal(data.citas_visibles, 2)
  assert.equal(data.citas_visibles, local.citas_visibles)
  assert.equal(data.origen, 'datos_aportados_por_el_usuario')
  for (const texto of ['Sesión caducada', 'dato-privado ' + h1, h1 + '\nPasaporte dato-privado']) {
    const descartado = C.pegar(texto)
    desconocido(descartado)
    assert.equal(C.paraMuse(descartado), '')
  }
})

test('Solo una indicación explícita de la sede sin horarios concurrentes da cero', async () => {
  for (const args of [
    undefined,
    {},
    { horarios: [] },
    { horarios: [h1], mensaje_sede: sinCitas },
  ]) {
    desconocido(await call(recuento, args))
  }
  const data = await call(recuento, { mensaje_sede: sinCitas })
  assert.equal(data.estado, 'sin_citas_visibles')
  assert.equal(data.citas_visibles, 0)
  assert.equal(data.verificado_por_servidor, false)
  await call(recuento, { mensaje_sede: 'Sesión caducada' }, true)
})

test('Un bloque inválido se rechaza completo, incluso si hay un horario válido', async () => {
  for (const item of [
    null,
    123,
    {},
    [h1],
    '29/02/2027 09:00',
    '31/04/2028 09:00',
    '01/00/2028 09:00',
    '00/02/2028 09:00',
    '01/03/2028 24:00',
    '01/03/2028 12:60',
    '1/3/2028 9:00',
    '09:00',
    h1 + '\n',
    'dato-privado ' + h1,
  ]) {
    await call(recuento, { horarios: [h2, item] }, true)
  }
  await call(recuento, { horarios: Array(101).fill(h1) }, true)
  const data = await call(recuento, { horarios: Array(100).fill(h1) })
  assert.equal(data.citas_visibles, 1)
})

test('No se aceptan documentos, nombres, URL ni campos libres. Los errores no los devuelven', async () => {
  for (const args of [
    null,
    [],
    {},
    { tramite: 'constructor' },
    { tramite: '__proto__' },
    { ...nie, provincia: 'Girona' },
    { ...nie, municipio: 'dato-privado' },
    { ...nie, pantalla: 'toString' },
    { ...nie, pantalla: { toString: null } },
    { ...nie, pasaporte: 'dato-privado' },
    { ...nie, url: 'https://dato-privado.test' },
  ])
    await call(solicitud, args, true)
  for (const args of [
    null,
    [],
    { horarios: h1 },
    { nombre: 'dato-privado' },
    { mensaje_sede: 'dato-privado' },
    { total_citas: 4 },
    { reserva_confirmada: true },
  ]) {
    await call(recuento, args, true)
  }
  for (const path of [
    '/solicitud',
    '/solicitud?tramite=nie&tramite=huellas',
    '/solicitud?tramite=nie&dni=dato-privado',
    '/avisos?nombre=dato-privado',
  ]) {
    const error = await json(await get(path), 400)
    assert.doesNotMatch(JSON.stringify(error), /dato-privado/)
  }
  assert.equal((await post('/recuento', { horarios: ['dato-privado'] })).status, 400)
})

test('Un conector antiguo recibe la guía de migración sin avisos ni históricos', async () => {
  const args = { ...nie, ultimo_aviso: 'manresa-nie-1797501000000' }
  const data = await call('consultar_avisos', args)
  desconocido(data)
  assert.equal(data.aviso, null)
  assert.equal(data.ultimo_aviso, undefined)
  assert.match(data.mensaje, /preparar_solicitud/)
  assert.deepEqual(data, await json(await get('/avisos?' + new URLSearchParams(args))))
  await call('consultar_avisos', { ...args, clave: 'dato-privado' }, true)
})

test('El contrato OpenAPI comparte los esquemas de entrada y las operaciones con MCP', async () => {
  const doc = await json(await get('/openapi.json'))
  const { tools } = (await rpc('tools/list')).result
  assert.deepEqual(doc.servers, [{ url: base }])
  assert.deepEqual(Object.keys(doc.paths).sort(), ['/busqueda', '/recuento', '/solicitud'])
  assert.equal(doc.paths['/busqueda'].get.operationId, busqueda)
  const guia = doc.paths['/solicitud'].get
  const contar = doc.paths['/recuento'].post
  assert.equal(guia.operationId, solicitud)
  assert.equal(contar.operationId, recuento)
  const schema = tools.find((t) => t.name === solicitud).inputSchema
  assert.deepEqual(
    Object.fromEntries(guia.parameters.map((p) => [p.name, p.schema])),
    schema.properties,
  )
  assert.deepEqual(
    guia.parameters.filter((p) => p.required).map((p) => p.name),
    schema.required,
  )
  assert.deepEqual(
    contar.requestBody.content['application/json'].schema,
    tools.find((t) => t.name === recuento).inputSchema,
  )
})

test('Los errores JSON-RPC distinguen formato, método y herramienta inválidos', async () => {
  const malformed = await json(await post('/mcp', '{'), 400)
  assert.equal(malformed.error.code, -32700)
  const invalid = await json(
    await post('/mcp', {
      jsonrpc: '2.0',
      method: 'ping',
      id: { nombre: 'dato-privado' },
    }),
  )
  assert.equal(invalid.error.code, -32600)
  assert.equal(invalid.id, null)
  assert.equal((await rpc('metodo/desconocido')).error.code, -32601)
  assert.equal((await rpc('tools/call', { name: 'reservar_cita' })).error.code, -32602)
})

test('La API limita métodos, origen, parámetros, formato y tamaño de cada cuerpo', async () => {
  for (const path of ['/mcp', '/recuento']) {
    const respuesta = await get(path)
    assert.equal(respuesta.status, 405)
    assert.equal(respuesta.headers.get('Allow'), 'POST')
    assert.equal((await post(path, {}, { Origin: 'https://ejemplo.test' })).status, 403)
    assert.equal((await post(path + '?dni=dato-privado', {})).status, 400)
    for (const mime of ['text/plain', 'application/json-patch+json']) {
      assert.equal((await post(path, {}, { 'Content-Type': mime })).status, 415)
    }
    assert.equal((await post(path, {}, { 'Content-Length': '32769' })).status, 413)
    const stream = new ReadableStream({
      start(controller) {
        const chunk = new TextEncoder().encode('á'.repeat(8192))
        controller.enqueue(chunk)
        controller.enqueue(chunk)
        controller.enqueue(new Uint8Array([10]))
        controller.close()
      },
    })
    assert.equal((await post(path, stream)).status, 413)
  }
  assert.equal((await post('/solicitud', {})).status, 405)
  assert.equal((await get('/fuentes.js')).status, 404)
})

test('El navegador de Muse puede acceder a ambos contratos desde su origen exacto sin credenciales', async () => {
  const origen = 'https://muse.ai'
  for (const path of ['/mcp', '/solicitud', '/recuento', '/busqueda', '/openapi.json']) {
    const pre = await worker.fetch(
      new Request(base + path, {
        method: 'OPTIONS',
        headers: { Origin: origen },
      }),
    )
    assert.equal(pre.status, 204)
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), origen)
    assert.equal(pre.headers.get('Access-Control-Allow-Credentials'), null)
    assert.match(pre.headers.get('Access-Control-Allow-Headers'), /MCP-Protocol-Version/i)
    assert.equal(
      (
        await worker.fetch(
          new Request(base + path, {
            method: 'OPTIONS',
            headers: { Origin: origen + '.ejemplo.org' },
          }),
        )
      ).status,
      403,
    )
  }
  const respuesta = await post(
    '/mcp',
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    { Origin: origen, 'MCP-Protocol-Version': '2025-11-25' },
  )
  assert.equal(respuesta.headers.get('Access-Control-Allow-Origin'), origen)
  assert.equal((await json(respuesta)).result.tools.length, 3)
  assert.equal((await post('/mcp', {}, { 'MCP-Protocol-Version': 'incompatible' })).status, 400)
})

test('El cliente recibe todos los campos de salida declarados incluso al rechazar datos', async () => {
  const { tools } = (await rpc('tools/list')).result
  const esquema = await json(await get('/openapi.json'))
  for (const tool of tools) {
    const api = esquema.paths[rutas[tool.name][0]][rutas[tool.name][1]]
    assert.deepEqual(api.responses[200].content['application/json'].schema, tool.outputSchema)
    const rechazo = await call(tool.name, { nombre: 'dato-privado' }, true)
    const valida = await call(tool.name, tool.name === recuento ? { horarios: [h1] } : nie)
    for (const campo of tool.outputSchema.required) {
      assert.ok(Object.hasOwn(rechazo, campo), campo)
      assert.ok(Object.hasOwn(valida, campo), campo)
    }
    assert.equal(rechazo.citas_visibles, null)
    assert.match(rechazo.mensaje, /datos personales/)
    assert.equal(rechazo.reserva_confirmada, false)
  }
})

test('El directorio oficial de Manresa solo acompaña la guía de NIE para ese municipio', async () => {
  const dato = await call(solicitud, nie)
  assert.equal(dato.oficina_referencia.nombre, 'Comisaría de Manresa')
  assert.equal(new URL(dato.oficina_referencia.directorio).hostname, 'sede.policia.gob.es')
  assert.equal(dato.citas_visibles, null)
  for (const p of [
    { municipio: 'Manresa', tramite: 'regreso' },
    { tramite: 'nie', municipio: 'Barcelona' },
    { tramite: 'nie' },
  ]) {
    assert.equal((await call(solicitud, p)).oficina_referencia, undefined)
  }
  await call('consultar_avisos', { ...nie, ultimo_aviso: 'dato-privado' }, true)
})

test('El contenido estático impide formularios, incrustación y llamadas de red desde el contador', async () => {
  const env = { ASSETS: { fetch: async () => new Response('CitaLibre') } }
  const pagina = await worker.fetch(new Request(base), env)
  const csp = pagina.headers.get('Content-Security-Policy')
  assert.match(csp, /form-action 'none'/)
  assert.match(csp, /connect-src 'none'/)
  assert.match(csp, /frame-ancestors 'none'/)
  assert.equal(pagina.headers.get('Referrer-Policy'), 'no-referrer')
  const zip = await worker.fetch(new Request(base + '/citalibre-extension.zip'), env)
  assert.match(zip.headers.get('Content-Disposition'), /attachment/)
})

test('Muse recibe un plan de búsqueda automática sin datos personales', async () => {
  const plan = await call(busqueda, {
    ...nie,
    cada_minutos: 15,
    modo: 'reservar',
  })
  desconocido(plan)
  assert.equal(plan.modo, 'reservar')
  assert.equal(plan.cada_minutos, 15)
  assert.equal(plan.enlace_solicitud.split('#')[0], sede)
  assert.equal(plan.oficina_referencia.nombre, 'Comisaría de Manresa')
  for (const lista of [
    'datos_para_la_sede',
    'antes_de_empezar',
    'cada_comprobacion',
    'al_encontrar',
    'detener_cuando',
    'ritmo',
  ])
    assert.ok(plan[lista].length > 0, lista)
  assert.match(plan.antes_de_empezar.join(' '), /tarea programada/)
  assert.match(plan.cada_comprobacion.join(' '), /contar_citas_visibles/)
  assert.match(plan.al_encontrar.join(' '), /código/)
  assert.match(plan.ritmo.join(' '), /captcha/)
  const aviso = await call(busqueda, nie)
  assert.equal(aviso.modo, 'avisar')
  assert.equal(aviso.cada_minutos, 15)
  assert.doesNotMatch(aviso.al_encontrar.join(' '), /primer horario de Manresa y avanza/)
  assert.deepEqual(
    plan,
    await json(
      await get('/busqueda?' + new URLSearchParams({ ...nie, cada_minutos: 15, modo: 'reservar' })),
    ),
  )
  for (const malo of [
    { ...nie, cada_minutos: 1 },
    { ...nie, cada_minutos: 500 },
    { ...nie, modo: 'todo' },
    { ...nie, pasaporte: 'dato-privado' },
    { ...nie, cada_minutos: '15' },
  ])
    await call(busqueda, malo, true)
  assert.equal((await get('/busqueda?tramite=nie&cada_minutos=5')).status, 400)
  assert.equal((await get('/busqueda?tramite=nie&cada_minutos=abc')).status, 400)
})

test('El recuento indica a Muse si debe avisar, seguir buscando o revisar', async () => {
  assert.equal(
    (await call(recuento, { lectura: 'navegador_muse', horarios: [h1, h2] })).accion_muse,
    'avisar_ya',
  )
  assert.equal((await call(recuento, { mensaje_sede: sinCitas })).accion_muse, 'seguir_buscando')
  assert.equal((await call(recuento, { horarios: [] })).accion_muse, 'revisar_pantalla')
  for (const name of ['constructor', 'toString', '__proto__']) {
    const { error } = await rpc('tools/call', { name, arguments: {} })
    assert.equal(error.code, -32602)
  }
})
