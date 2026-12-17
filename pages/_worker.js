import { elegir, oficinas, provincia, tramites } from './catalogo.js'
import { consultar } from './fuentes.js'

const version = '1.1.0'
const instrucciones =
  'Consulta avisos públicos de terceros. Nunca confirmes plazas ni reservas. Responde en lenguaje sencillo con oficina, trámite, fuente, hora de Madrid y enlace a la sede. Solo si aviso es distinto de null hay una detección reciente. Cita el enlace de la fuente. En cada nueva consulta usa ultimo_aviso con el último aviso.id comunicado para esa búsqueda. No repitas el mismo aviso.id ni notifiques históricos o errores como citas. No pidas documentos ni credenciales. Si el usuario pide seguimiento, confirma si puedes programarlo en tu propio cliente. Esta herramienta solo consulta.'

const tools = [
  {
    name: 'consultar_avisos',
    title: 'Consultar avisos de Extranjería en Barcelona',
    description:
      'Busca citas detectadas en la última hora para el trámite y lugar elegidos. Pregunta por los datos que falten. Distingue pedir el NIE por primera vez, huellas y recogida de la tarjeta. Hay desglose municipal para huellas. Si falta el desglose, ofrece ampliar a la provincia y pide permiso antes de hacerlo. Nunca atribuyas datos provinciales a una oficina.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['municipio', 'tramite'],
      properties: {
        provincia: { type: 'string', enum: ['Barcelona'], default: 'Barcelona' },
        municipio: {
          type: 'string',
          enum: [...oficinas, provincia],
          description:
            'Municipio concreto. Barcelona es la ciudad. Para todas las oficinas elige «Toda la provincia de Barcelona».',
        },
        ultimo_aviso: {
          type: 'string',
          maxLength: 90,
          description:
            'Opcional. En consultas periódicas, devuelve el aviso.id que ya comunicaste para ese mismo municipio y trámite. Omítelo en la primera consulta.',
        },
        tramite: {
          type: 'string',
          enum: Object.keys(tramites),
          description: Object.entries(tramites)
            .map(([id, t]) => id + ' = ' + t.nombre)
            .join('. '),
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
]

// Los clientes que solo leen REST pueden descubrir la misma consulta que MCP.
function openapi(origen) {
  const [tool] = tools
  const parameters = Object.entries(tool.inputSchema.properties).map(([name, schema]) => ({
    name,
    in: 'query',
    required: tool.inputSchema.required.includes(name),
    schema,
  }))
  return {
    openapi: '3.1.0',
    info: { title: 'CitaLibre', version, description: instrucciones },
    servers: [{ url: origen }],
    paths: {
      '/avisos': {
        get: {
          operationId: tool.name,
          summary: tool.title,
          description: tool.description,
          parameters,
          responses: {
            200: {
              description:
                'Resultado de la consulta. Solo aviso distinto de null señala una detección reciente sin comunicar.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      estado: { type: 'string' },
                      mensaje: { type: 'string' },
                      aviso: {
                        type: ['object', 'null'],
                        properties: {
                          id: { type: 'string' },
                          hora_madrid: { type: 'string' },
                          fuente: { type: 'string' },
                          enlace: { type: 'string', format: 'uri' },
                          oficinas: { type: 'array', items: { type: 'string' } },
                        },
                      },
                      sede_oficial: { type: 'string', format: 'uri' },
                    },
                  },
                },
              },
            },
            400: { description: 'Parámetros incorrectos.' },
            503: { description: 'No se han podido consultar las fuentes para este ámbito.' },
          },
        },
      },
    },
  }
}

const cabeceras = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { ...cabeceras, ...extra } })
const invalido = {
  error:
    'Elige un municipio de Barcelona y un trámite válido. No envíes datos personales. Si usabas la versión anterior, vuelve a copiar el mensaje desde la portada.',
}

async function rpc(p, origen, ctx) {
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
        serverInfo: { name: 'citalibre', version },
        capabilities: { tools: {} },
        instructions: instrucciones,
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
      const args = p.params.arguments
      const filtro = args?.tramite && args?.municipio && elegir(args)
      const data = filtro ? await consultar(filtro, origen, ctx) : invalido
      result = {
        content: [{ type: 'text', text: JSON.stringify(data) }],
        structuredContent: data,
        isError: !filtro || data.estado === 'fuente_no_disponible',
      }
      break
    }
    default:
      return fallo(-32601, 'Método desconocido')
  }
  return json({ jsonrpc: '2.0', id, result })
}
const assets = new Set([
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/catalogo.js',
  '/manresa.svg',
  '/icon.svg',
])

export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url),
      path = u.pathname.replace(/\/$/, '') || '/'
    if (path === '/openapi.json' && request.method === 'GET') return json(openapi(u.origin))
    if (path === '/avisos') {
      if (request.method !== 'GET') return json({ error: 'Usa GET' }, 405, { Allow: 'GET' })
      const p = Object.fromEntries(u.searchParams)
      const filtro = elegir(p)
      if (!filtro || Object.keys(p).length !== u.searchParams.size) return json(invalido, 400)
      const data = await consultar(filtro, u.origin, ctx)
      return json(data, data.estado === 'fuente_no_disponible' ? 503 : 200)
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
      return rpc(obj, u.origin, ctx)
    }
    if (assets.has(path) && ['GET', 'HEAD'].includes(request.method))
      return env.ASSETS.fetch(request)
    return json({ error: 'Ruta no encontrada' }, 404)
  },
}
