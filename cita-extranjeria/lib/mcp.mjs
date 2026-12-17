// MCP stdio con JSON-RPC delimitado por líneas. stdout se reserva al protocolo.
import { createInterface } from 'node:readline'
import { C, dias, plan, resumen, esperar, abrirSede } from './plan.mjs'
const opciones = {
  provincia: { type: 'string', enum: C.provincias },
  tramite: { type: 'string', enum: Object.keys(C.tramites) },
}
const horario = {
  ...opciones,
  dia: { type: 'string', enum: dias, default: 'jueves' },
  hora: { type: 'string', pattern: '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$' },
  antes: { type: 'integer', minimum: 0, maximum: 15, default: 5 },
}
function tool(name, description, properties = {}, readOnlyHint = true) {
  return {
    name,
    description,
    inputSchema: {
      type: 'object',
      properties,
      required: Object.keys(properties).filter((x) => !['dia', 'antes'].includes(x)),
      additionalProperties: false,
    },
    annotations: { readOnlyHint, destructiveHint: false, openWorldHint: !readOnlyHint },
  }
}
const tools = [
  tool(
    'listar_tramites',
    'Devuelve el catálogo local de provincias y trámites. No comprueba disponibilidad.',
  ),
  tool(
    'preparar_enlace',
    'Genera un enlace a la sede con la preferencia de provincia y trámite para la extensión opcional.',
    opciones,
  ),
  tool(
    'calcular_aviso',
    'Calcula la siguiente fecha en Madrid sin crear el aviso. La hora la indica el usuario.',
    horario,
  ),
  tool(
    'abrir_sede',
    'Abre una vez el navegador local a petición del usuario. Identificación y reserva manuales.',
    opciones,
    false,
  ),
  tool(
    'programar_aviso',
    'Abre la sede una vez a la hora indicada menos el margen. Requiere mantener este proceso y el escritorio activos. No reserva.',
    horario,
    false,
  ),
  tool('estado_aviso', 'Consulta el estado del temporizador local, sin acceder a la sede.'),
  tool('cancelar_aviso', 'Detiene la espera local. Nunca cancela una cita oficial.', {}, false),
]
const versiones = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
export function controlador({ abrir = abrirSede, espera = esperar } = {}) {
  let actual = null
  function stop() {
    if (actual?.activo) {
      actual.activo = false
      actual.estado = 'cancelado'
      actual.control.abort()
    }
  }
  function estado() {
    return actual
      ? { ...resumen(actual.p), estado: actual.estado, activo: actual.activo }
      : { estado: 'sin_aviso', activo: false }
  }
  async function ejecutar(nombre, datos) {
    const t = tools.find((x) => x.name === nombre)
    if (
      !t ||
      !datos ||
      typeof datos !== 'object' ||
      Array.isArray(datos) ||
      Object.keys(datos).some((k) => !Object.hasOwn(t.inputSchema.properties, k)) ||
      t.inputSchema.required.some((k) => !Object.hasOwn(datos, k))
    )
      throw Error('Argumentos no admitidos. Usa solo las preferencias públicas solicitadas.')
    if (nombre === 'listar_tramites')
      return {
        tramites: Object.fromEntries(Object.entries(C.tramites).map(([k, [label]]) => [k, label])),
        provincias: C.provincias,
      }
    if (nombre === 'cancelar_aviso') stop()
    if (['estado_aviso', 'cancelar_aviso'].includes(nombre)) return estado()
    if (Object.entries(datos).some(([k, v]) => k !== 'antes' && typeof v !== 'string'))
      throw Error('Formato no admitido.')
    const cfg = C.perfil(datos.provincia, datos.tramite)
    if (nombre === 'preparar_enlace') return { url: C.enlace(cfg) }
    if (nombre === 'calcular_aviso') return resumen(plan(datos))
    if (actual?.activo)
      throw Error('Ya hay un aviso activo. Consulta estado_aviso o cancélalo antes.')
    if (nombre === 'abrir_sede')
      return {
        url: await abrir(cfg),
        estado: 'Se ha solicitado abrir el navegador. No se ha reservado cita.',
      }
    const p = plan(datos)
    const job = (actual = { p, estado: 'en_espera', activo: true, control: new AbortController() })
    espera(p, {
      signal: job.control.signal,
      abrir,
      emitir: (event) => {
        if (!job.activo) return
        if (event === 'manual') {
          job.estado = 'abrir_manualmente'
          return
        }
        if (job.estado !== 'abrir_manualmente') job.estado = event
      },
    })
      .catch(() => {
        if (job.activo) job.estado = 'error'
      })
      .finally(() => {
        job.activo = false
      })
    return {
      ...estado(),
      url: C.enlace(p),
      condicion: 'Solo mientras se mantenga activa esta sesión de MCP. No consulta plazas.',
    }
  }
  async function manejar(msg) {
    const { id, method, params = {} } = msg ?? {}
    const error = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })
    if (msg?.jsonrpc !== '2.0' || typeof method !== 'string')
      return error(-32600, 'Petición inválida')
    if (id === undefined) return
    let result
    if (method === 'initialize')
      result = {
        protocolVersion: versiones.includes(params?.protocolVersion)
          ? params.protocolVersion
          : versiones[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'cita-extranjeria', version: '0.1.0' },
        instructions:
          'Nunca solicites identificadores personales. Son recordatorios, no confirmaciones ni avisos de disponibilidad.',
      }
    else if (method === 'ping') result = {}
    else if (method === 'tools/list') result = { tools }
    else if (method === 'tools/call') {
      try {
        const data = await ejecutar(params.name, params.arguments ?? {})
        result = { content: [{ type: 'text', text: JSON.stringify(data) }] }
      } catch (e) {
        result = {
          isError: true,
          content: [
            { type: 'text', text: e instanceof TypeError ? 'Parámetros incorrectos.' : e.message },
          ],
        }
      }
    } else return error(-32601, 'Método no admitido')
    return { jsonrpc: '2.0', id, result }
  }
  return { manejar, stop }
}
export async function servidor() {
  const server = controlador()
  const io = createInterface({ input: process.stdin, crlfDelay: Infinity })
  try {
    for await (const line of io) {
      let response
      try {
        response = await server.manejar(JSON.parse(line))
      } catch {
        response = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }
      }
      if (response) process.stdout.write(JSON.stringify(response) + '\n')
    }
  } finally {
    server.stop()
  }
}
