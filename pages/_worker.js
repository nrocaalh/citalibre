// Cita local. Demostración aislada, sin consultas ni reservas en Extranjería.
// Ninguna ruta guarda preferencias, recibe credenciales o llama a servicios externos.
const params = {
  provincia: { type: 'string', enum: ['Barcelona'], default: 'Barcelona' },
  municipio: { type: 'string', enum: ['Manresa'], default: 'Manresa' },
  tramite: { type: 'string', enum: ['nie', 'huellas', 'recogida'], default: 'nie' },
  prueba: {
    type: 'string',
    pattern: '^[a-f0-9]{16}$',
    description: 'Identificador público de la simulación.',
  },
  desde: {
    type: 'integer',
    minimum: 0,
    maximum: 4102444800,
    description: 'Segundo Unix de inicio. 0 indica una prueba inmediata.',
  },
}
const tools = [
  {
    name: 'consultar_avisos',
    description:
      'Solo simulación. Devuelve un aviso ficticio según la hora de la consulta. Nunca indica disponibilidad real. No guarda datos ni activa suscripciones.',
    inputSchema: { type: 'object', properties: params, additionalProperties: false },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
]
const cabeceras = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { ...cabeceras, ...extra } })
const invalido = {
  demo: true,
  error:
    'Parámetros de prueba incorrectos. Abre la portada para crear una consulta. No envíes datos personales.',
}
async function consultar(p, now) {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    Object.keys(p).some((k) => !Object.hasOwn(params, k))
  )
    return null
  const {
    provincia = 'Barcelona',
    municipio = 'Manresa',
    tramite = 'nie',
    prueba = '0000000000000000',
    desde = 0,
  } = p
  if (
    provincia !== 'Barcelona' ||
    municipio !== 'Manresa' ||
    !params.tramite.enum.includes(tramite) ||
    typeof prueba !== 'string' ||
    !/^[0-9a-f]{16}$/.test(prueba) ||
    !Number.isInteger(desde) ||
    desde < 0 ||
    desde > 4102444800
  )
    return null
  const estado =
    desde === 0 || (now >= desde && now < desde + 600)
      ? 'aviso_simulado'
      : now < desde
        ? 'pendiente'
        : 'caducado'
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode([prueba, tramite, desde, estado, 'cita-local-demo-3'].join('|')),
  )
  const codigo = Array.from(new Uint8Array(bytes).slice(0, 4), (b) =>
    b.toString(16).padStart(2, '0'),
  )
    .join('')
    .toUpperCase()
  return {
    demo: true,
    estado,
    codigo,
    provincia,
    municipio,
    tramite,
    consulta_utc: new Date(now * 1000).toISOString(),
    aviso: estado === 'aviso_simulado' ? 'Simulación de un horario ficticio en Manresa.' : null,
    disponibilidad_real: 'desconocida',
    nota: 'Prueba técnica. Sin datos oficiales. No hay cita reservada ni notificaciones activadas por este servicio.',
  }
}
async function rpc(p, now) {
  const id = p?.id ?? null
  const fallo = (code, message) => json({ jsonrpc: '2.0', id, error: { code, message } })
  if (
    !p ||
    p.jsonrpc !== '2.0' ||
    typeof p.method !== 'string' ||
    (!['string', 'number'].includes(typeof id) && id !== null)
  )
    return fallo(-32600, 'Petición inválida')
  if (p.id === undefined) return new Response(null, { status: 202 })
  let result
  switch (p.method) {
    case 'initialize': {
      const v = p.params?.protocolVersion
      result = {
        protocolVersion: ['2025-11-25', '2025-06-18', '2025-03-26'].includes(v) ? v : '2025-11-25',
        serverInfo: { name: 'cita-local-demo', version: '0.3.0' },
        capabilities: { tools: {} },
        instructions:
          'Este conector solo simula avisos. Nunca digas que hay disponibilidad real. No solicites datos personales.',
      }
      break
    }
    case 'ping':
      result = {}
      break
    case 'tools/list':
      result = { tools }
      break
    case 'tools/call': {
      if (p.params?.name !== 'consultar_avisos') return fallo(-32602, 'Herramienta desconocida')
      const data = await consultar(p.params.arguments ?? {}, now)
      result = {
        content: [{ type: 'text', text: JSON.stringify(data ?? invalido) }],
        isError: !data,
      }
      break
    }
    default:
      return fallo(-32601, 'Método desconocido')
  }
  return json({ jsonrpc: '2.0', id, result })
}
const assets = new Set(['/', '/index.html', '/style.css', '/app.js', '/manresa.svg', '/icon.svg'])

export default {
  async fetch(request, env) {
    const u = new URL(request.url),
      path = u.pathname.replace(/\/$/, '') || '/'
    const now = Math.floor(Date.now() / 1000)
    if (path === '/avisos') {
      if (request.method !== 'GET') return json({ error: 'Usa GET' }, 405, { Allow: 'GET' })
      const p = Object.fromEntries(u.searchParams)
      if (Object.hasOwn(p, 'desde')) {
        if (!/^\d{1,10}$/.test(p.desde)) return json(invalido, 400)
        p.desde = Number(p.desde)
      }
      const data = await consultar(p, now)
      return data ? json(data) : json(invalido, 400)
    }
    if (path === '/mcp') {
      const origin = request.headers.get('Origin')
      if (origin && origin !== u.origin) return json({ error: 'Origen no admitido' }, 403)
      if (request.method !== 'POST')
        return json({ error: 'MCP usa POST. Para ver JSON en un navegador usa /avisos.' }, 405, {
          Allow: 'POST',
        })
      if (!/^application\/json\b/i.test(request.headers.get('content-type') || ''))
        return json({ error: 'Se requiere JSON' }, 415)
      if (Number(request.headers.get('content-length')) > 32768)
        return json({ error: 'Petición demasiado grande' }, 413)
      let obj
      try {
        let text = '',
          size = 0
        const decoder = new TextDecoder()
        for await (const part of request.body) {
          size += part.byteLength
          if (size > 32768) return json({ error: 'Petición demasiado grande' }, 413)
          text += decoder.decode(part, { stream: true })
        }
        obj = JSON.parse(text + decoder.decode())
      } catch {
        return json(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } },
          400,
        )
      }
      return rpc(obj, now)
    }
    if (assets.has(path) && ['GET', 'HEAD'].includes(request.method))
      return env.ASSETS.fetch(request)
    return json({ error: 'Ruta no encontrada' }, 404)
  },
}
