import test from 'node:test'
import assert from 'node:assert/strict'
import { C, plan, mostrar, calendario, esperar } from '../lib/plan.mjs'
import { controlador } from '../lib/mcp.mjs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cfg = { provincia: 'Barcelona', tramite: 'nie' }
const pref = { ...cfg, hora: '09:00' }
const now = Date.parse('2026-12-17T06:00:00Z')
test('52 provincias, todos los trámites y enlace en el dominio oficial', () => {
  assert.equal(new Set(C.provincias).size, 52)
  for (const provincia of C.provincias)
    for (const tramite of Object.keys(C.tramites)) {
      const p = { provincia, tramite }
      const u = C.enlace(p)
      assert.equal(u.split('#')[0], C.sede)
      assert.deepEqual(C.leer(u), { ...p, hora: 0 })
    }
  assert.equal(C.provincia('Avila'), 'Ávila')
  assert.equal(C.provincia('Lérida'), 'Lleida')
})
test('un enlace ajeno o de un trámite no admitido nunca activa la extensión', () => {
  for (const u of [
    'https://ejemplo.org/',
    'https://icp.administracionelectronica.gob.es.falso.org/icpplus/index.html#cita-local=v1.8.nie.0',
    C.sede + '#cita-local=v1.8.constructor.0',
    C.sede + '#cita-local=v1.99.nie.0',
  ])
    assert.equal(C.leer(u), null)
  assert.throws(() => C.enlace({ ...cfg, provincia: 'Barcelona; open' }))
  assert.equal(C.leer(C.enlace(cfg, now + 60000), now).hora, now + 60000)
  assert.equal(C.leer(C.enlace(cfg, now - 1), now).hora, 0)
})
test('no confundir un NIE con los certificados ni con un trámite especial', () => {
  const correcto = { label: 'POLICIA-ASIGNACIÓN DE NIE' }
  const otros = [
    { label: 'POLICIA-CERTIFICADOS Y ASIGNACION NIE' },
    { label: 'POLICÍA-ASIGNACIÓN NIE NO RESIDENTE NO COMUNITARIO' },
  ]
  assert.equal(C.elegir(otros, cfg, 'tramite'), null)
  assert.equal(C.elegir([...otros, correcto], cfg, 'tramite'), correcto)
  assert.equal(C.elegir([correcto, correcto], cfg, 'tramite'), null)
  assert.equal(C.elegir([{ ...correcto, disabled: true }], cfg, 'tramite'), null)
  assert.equal(C.elegir([correcto], { ...cfg, tramite: 'otro' }, 'tramite'), null)
})
test('variantes de nombres oficiales', () => {
  for (const [tramite, label] of Object.entries({
    huellas:
      'POLICÍA-TOMA DE HUELLAS (EXPEDICIÓN DE TARJETA) INICIAL, RENOVACIÓN, DUPLICADO Y LEY 14/2013',
    ue: 'POLICIA-CERTIFICADO DE REGISTRO DE CIUDADANO DE LA U.E.',
    recogida: 'POLICIA - RECOGIDA DE TARJETA DE IDENTIDAD DE EXTRANJERO (TIE)',
    regreso: 'AUTORIZACIÓN DE REGRESO',
    invitacion: 'POLICIA-CARTA DE INVITACIÓN',
    concordancia: 'POLICIA - CERTIFICADOS CONCORDANCIA',
  }))
    assert.equal(C.elegir([{ label }], { ...cfg, tramite }, 'tramite')?.label, label)
})
test('sin plaza, opción desactivada, error de sesión, opción con fecha y hora', () => {
  const op = { label: 'Jueves 17/12/2026 a las 10:04' }
  assert.equal(C.resultado({ opciones: [op] }), 'opciones')
  for (const aviso of ['No hay citas disponibles', 'No existen citas', 'NO SE DISPONE DE CITAS']) {
    assert.equal(C.resultado({ aviso }), 'agotadas')
    assert.equal(C.resultado({ aviso, opciones: [op] }), 'revisar')
  }
  assert.equal(C.resultado({ aviso: 'La sesión ha caducado', opciones: [op] }), 'revisar')
  assert.equal(C.resultado({ opciones: [{ ...op, disabled: true }] }), 'revisar')
  assert.equal(C.resultado({ aviso: 'Elija oficina' }), 'revisar')
})
test('hora peninsular de invierno y de verano, siguiente jueves y medianoche', () => {
  const p = plan(pref, now)
  assert.equal(p.objetivo, Date.parse('2026-12-17T08:00:00Z'))
  assert.equal(p.abrir, p.objetivo - 300000)
  assert.equal(plan(pref, p.objetivo + 60000).objetivo, p.objetivo + 7 * 86400000)
  assert.equal(plan(pref, p.objetivo - 50000).abrir, p.objetivo - 50000)
  assert.equal(
    plan(pref, Date.parse('2026-07-15T00:00:00Z')).objetivo,
    Date.parse('2026-07-16T07:00:00Z'),
  )
  assert.match(mostrar(plan({ ...pref, hora: '00:02' }, now).abrir), /^2026-12-23 23:57/)
})
test('validar horario y cambios de hora', () => {
  for (const opt of [
    { hora: '24:00' },
    { hora: '2:00' },
    { hora: '08:66' },
    { antes: -1 },
    { antes: 16 },
    { dia: 'holiday' },
  ])
    assert.throws(() => plan({ ...pref, ...opt }, now))
  for (const ts of ['2026-03-27', '2026-10-23'])
    assert.throws(() => plan({ ...pref, dia: 'domingo', hora: '02:10' }, Date.parse(ts)))
})
test('calendario semanal con zona horaria, aviso y líneas plegadas', () => {
  const ics = calendario(plan(pref, now), true, now)
  assert.match(ics, /DTSTART;TZID=Europe\/Madrid:20261217T090000/)
  assert.match(ics, /FREQ=WEEKLY;BYDAY=TH/)
  assert.match(ics, /TRIGGER:-PT5M/)
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
  assert.ok(ics.replaceAll('\r\n ', '').includes(C.enlace(cfg)))
  assert.ok(!calendario(plan(pref, now)).includes('FREQ=WEEKLY'))
})
test('reloj simulado, una única apertura y sin reintentos', async () => {
  for (const fail of [true, false]) {
    let t = now,
      n = 0,
      events = []
    await esperar(plan(pref, now), {
      now: () => t,
      pausa: async (ms) => {
        t += ms
      },
      abrir: async () => {
        n++
        if (fail) throw Error()
      },
      emitir: (e) => events.push(e),
    })
    assert.equal(n, 1)
    assert.deepEqual(events, [fail ? 'manual' : 'abierto', 'hora'])
  }
})
test('suspensión y cancelación no abren el navegador', async () => {
  const p = plan(pref, now)
  let n = 0
  await esperar(p, {
    now: () => p.objetivo + 120000,
    abrir: async () => {
      n++
    },
  })
  await assert.rejects(
    esperar(p, {
      signal: AbortSignal.abort(),
      now: () => p.abrir,
      abrir: async () => {
        n++
      },
    }),
  )
  assert.equal(n, 0)
})
test('MCP por stdio no escribe mensajes ajenos al protocolo', () => {
  const mensajes = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
  ]
  const input = mensajes.map((x) => JSON.stringify({ jsonrpc: '2.0', ...x })).join('\n') + '\n'
  const out = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../cita.mjs', import.meta.url)), 'mcp'],
    { input, encoding: 'utf8' },
  )
  assert.equal(out.status, 0)
  const replies = out.stdout
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
  assert.equal(replies.length, 2)
  assert.equal(replies[0].result.protocolVersion, '2025-06-18')
  assert.equal(replies[1].result.tools.length, 7)
})
test('MCP rechaza campos personales y avisos simultáneos y permite cancelar', async () => {
  const s = controlador({
    abrir: async () => {
      throw Error('No debe abrirse')
    },
    espera: async () => {},
  })
  const call = async (name, args = {}) =>
    (
      await s.manejar({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      })
    ).result
  const bad = await call('preparar_enlace', { ...cfg, pasaporte: 'dato-privado' })
  assert.equal(bad.isError, true)
  assert.ok(!JSON.stringify(bad).includes('dato-privado'))
  const fake = controlador({
    espera: (_, { signal }) => new Promise((resolve) => signal.addEventListener('abort', resolve)),
  })
  const request = (name, args) =>
    fake.manejar({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
  await request('programar_aviso', pref)
  assert.equal((await request('programar_aviso', pref)).result.isError, true)
  assert.match((await request('cancelar_aviso', {})).result.content[0].text, /cancelado/)
})
