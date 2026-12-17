import {
  C,
  lugares,
  tramites,
  pantallas,
  preparar,
  contar,
  vigilar,
  modos,
  frecuencia,
  patron,
  mensajeSinCitas,
} from './catalogo.js'

const version = '2.1.0'
const protocolos = ['2025-11-25', '2025-06-18', '2025-03-26']
const instrucciones =
  'CitaLibre ayuda a Muse a conseguir citas de Extranjería en la sede oficial (provincia de Barcelona). Si la persona quiere que busques citas por ella o que le avises cuando haya, llama a buscar_cita_automatica y sigue el plan: pide los datos que exige la sede, crea una tarea programada en Muse y, en cada comprobación, entra en icp.administracionelectronica.gob.es con tu navegador, lee los horarios seleccionables y llama a contar_citas_visibles con lectura navegador_muse. Cuando accion_muse sea avisar_ya, avisa enseguida. Reserva solo si la persona lo ha autorizado (modo reservar) y nunca digas que hay cita sin la confirmación de la sede. Los datos personales y los códigos que te dé la persona se escriben solo en la sede: no los envíes a CitaLibre ni a otros servicios. Respeta el ritmo del plan, no abras sesiones en paralelo y no intentes saltar captchas ni bloqueos: pide ayuda a la persona. Si solo quiere orientación, usa preparar_solicitud y explica el siguiente paso en lenguaje sencillo. No uses webs de terceros. Sin una pantalla de resultados no sabes si quedan citas: nunca conviertas null en cero.'
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}
const uri = { type: 'string', format: 'uri' }
const texto = { type: 'string' }
const horarios = {
  type: 'array',
  maxItems: 100,
  items: { type: 'string', pattern: patron, maxLength: 16 },
}
const baseSalida = {
  estado: {
    type: 'string',
    enum: ['sin_comprobar', 'horarios_visibles', 'sin_citas_visibles'],
  },
  mensaje: texto,
  citas_visibles: {
    type: ['integer', 'null'],
    minimum: 0,
    description: 'Número de horarios distintos de la misma pantalla. null significa sin comprobar.',
  },
  total_citas: {
    type: 'null',
    description: 'No se dispone del inventario completo.',
  },
  horarios,
  reserva_confirmada: {
    type: 'boolean',
    const: false,
    description: 'El MCP no confirma reservas.',
  },
}
const esquemaSalida = (campos) => ({
  type: 'object',
  properties: { ...baseSalida, ...campos, error: texto },
  required: Object.keys(baseSalida),
})
const tools = [
  {
    name: 'buscar_cita_automatica',
    title: 'Buscar cita automáticamente y avisar',
    outputSchema: esquemaSalida({
      provincia: texto,
      municipio: texto,
      tramite: texto,
      nombre_tramite: texto,
      modo: { type: 'string', enum: modos },
      cada_minutos: { type: 'integer' },
      enlace_solicitud: uri,
      sede_oficial: uri,
      oficina_referencia: { type: 'object' },
      datos_para_la_sede: { type: 'array', items: texto },
      antes_de_empezar: { type: 'array', items: texto },
      cada_comprobacion: { type: 'array', items: texto },
      al_encontrar: { type: 'array', items: texto },
      detener_cuando: { type: 'array', items: texto },
      ritmo: { type: 'array', items: texto },
    }),
    description:
      'Úsala cuando la persona quiera que busques cita por ella, que le avises cuando haya citas o que se la reserves. Devuelve el plan para que Muse revise la sede oficial periódicamente con su navegador y una tarea programada, cuente los horarios y avise o reserve con permiso. No recibe datos personales.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['tramite'],
      properties: {
        provincia: {
          type: 'string',
          enum: ['Barcelona'],
          default: 'Barcelona',
        },
        municipio: {
          type: 'string',
          enum: lugares,
          description: 'Oficina preferida. Omítelo si acepta cualquier oficina de la provincia.',
        },
        tramite: {
          type: 'string',
          enum: tramites,
          description: tramites.map((t) => t + ' = ' + C.tramites[t][0]).join('. '),
        },
        cada_minutos: {
          type: 'integer',
          minimum: frecuencia.minimo,
          maximum: frecuencia.maximo,
          default: frecuencia.defecto,
          description: 'Cada cuántos minutos revisa Muse la sede.',
        },
        modo: {
          type: 'string',
          enum: modos,
          default: 'avisar',
          description:
            'avisar: solo avisa cuando haya horarios. reservar: con permiso expreso de la persona, elige el primer horario y completa la reserva.',
        },
      },
    },
    annotations,
  },
  {
    name: 'preparar_solicitud',
    title: 'Pedir cita de Extranjería en la sede',
    outputSchema: esquemaSalida({
      provincia: texto,
      municipio: texto,
      tramite: texto,
      nombre_tramite: texto,
      sede_oficial: uri,
      enlace_solicitud: uri,
      procedimiento: uri,
      ayuda: uri,
      pantalla: texto,
      siguiente_paso: texto,
      pasos: { type: 'array', items: texto },
      guia_muse: {
        type: 'object',
        properties: {
          dominio: texto,
          accion: {
            type: 'string',
            enum: ['abrir_o_compartir_enlace', 'contar_con_permiso', 'guiar_sin_reiniciar'],
          },
          ceder_control: { type: 'boolean' },
          instrucciones: texto,
        },
      },
      documentacion_nie: {
        type: 'object',
        properties: {
          requisitos: uri,
          formulario_ex15: uri,
          tasa_790_012: uri,
        },
      },
      oficina_referencia: {
        type: 'object',
        properties: {
          nombre: texto,
          direccion: texto,
          telefono: texto,
          directorio: uri,
          nota: texto,
        },
      },
    }),
    description:
      'Prepara el enlace a la solicitud oficial y explica el siguiente paso según la pantalla. Si pide cuántas citas hay y aún no ha visto horarios, usa esta herramienta. No consulta la sesión ni hace una reserva. Distingue la asignación de NIE de huellas y recogida de TIE.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['tramite'],
      properties: {
        provincia: {
          type: 'string',
          enum: ['Barcelona'],
          default: 'Barcelona',
        },
        municipio: {
          type: 'string',
          enum: lugares,
          description:
            'Preferencia de la persona. Barcelona es la ciudad. Omítelo si acepta toda la provincia. La sede mostrará las oficinas aplicables.',
        },
        tramite: {
          type: 'string',
          enum: tramites,
          description: tramites.map((t) => t + ' = ' + C.tramites[t][0]).join('. '),
        },
        pantalla: {
          type: 'string',
          enum: Object.keys(pantallas),
          default: 'provincia',
          description:
            'Pantalla en la que se encuentra la persona. ' +
            Object.entries(pantallas)
              .map(([k, v]) => k + ' = ' + v)
              .join('. '),
        },
      },
    },
    annotations,
  },
  {
    name: 'contar_citas_visibles',
    title: 'Contar los horarios que muestra la sede',
    outputSchema: esquemaSalida({
      origen: {
        type: 'string',
        enum: ['datos_aportados_por_el_usuario', 'pantalla_compartida_con_muse'],
      },
      verificado_por_servidor: { type: 'boolean', const: false },
      alcance: texto,
      accion_muse: {
        type: 'string',
        enum: ['avisar_ya', 'seguir_buscando', 'revisar_pantalla'],
        description:
          'avisar_ya: avisa a la persona ahora. seguir_buscando: sin citas, espera a la próxima comprobación. revisar_pantalla: no se ha podido leer.',
      },
    }),
    description:
      'Úsala si la persona te pide leer su pantalla de resultados en icp.administracionelectronica.gob.es o te indica qué horarios le ofrece la sede o que no hay citas. Solo incluye las opciones seleccionables de la misma oficina, trámite y pantalla, nunca citas ya confirmadas. Cuenta horarios distintos, no el total de plazas. No uses horarios de ejemplo, de recordatorios o de citas ya reservadas. No inventes datos ni indiques que has verificado la web.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        lectura: {
          type: 'string',
          enum: ['usuario', 'navegador_muse'],
          default: 'usuario',
          description:
            'Usa navegador_muse solo si la persona te permite ver los resultados en el dominio oficial. Si te comunica los horarios, usa usuario.',
        },
        horarios: {
          ...horarios,
          description:
            'Solo fechas y horas en formato DD/MM/AAAA HH:MM. Una lista vacía no significa cero.',
        },
        mensaje_sede: {
          type: 'string',
          enum: [mensajeSinCitas],
          description:
            'Solo si la sede indica explícitamente que no hay citas para la consulta. Omite este campo en cualquier otro caso, incluido un bloqueo o una sesión caducada.',
        },
      },
    },
    annotations,
  },
]

const rutas = {
  preparar_solicitud: '/solicitud',
  contar_citas_visibles: '/recuento',
  buscar_cita_automatica: '/busqueda',
}

function openapi(origen) {
  const paths = {}
  for (const tool of tools) {
    const post = tool.name === 'contar_citas_visibles'
    const schema = tool.inputSchema
    paths[rutas[tool.name]] = {
      [post ? 'post' : 'get']: {
        operationId: tool.name,
        summary: tool.title,
        description: tool.description,
        ...(post
          ? {
              requestBody: {
                required: true,
                content: { 'application/json': { schema } },
              },
            }
          : {
              parameters: Object.entries(schema.properties).map(([name, value]) => ({
                name,
                in: 'query',
                required: schema.required.includes(name),
                schema: value,
              })),
            }),
        responses: {
          200: {
            description:
              'El total de plazas es desconocido. Una respuesta no constituye una reserva.',
            content: {
              'application/json': { schema: tool.outputSchema },
            },
          },
          400: {
            description: 'Revisa los campos. No envíes datos personales.',
          },
        },
      },
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'CitaLibre', version, description: instrucciones },
    servers: [{ url: origen }],
    paths,
  }
}

const cabeceras = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { ...cabeceras, ...extra },
  })
const invalido = {
  error: 'Revisa el trámite, el lugar o los horarios. No envíes datos personales.',
}

// Una consulta antigua nunca reactiva las fuentes retiradas ni produce avisos.
function anterior(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null
  const { ultimo_aviso, ...resto } = p
  const guia = preparar({ tramite: 'nie', ...resto })
  if (!guia) return null
  if (ultimo_aviso !== undefined) {
    const prefijo = C.normal(guia.municipio).replaceAll(' ', '-') + '-' + guia.tramite + '-'
    if (
      typeof ultimo_aviso !== 'string' ||
      !ultimo_aviso.startsWith(prefijo) ||
      !/^\d{13}$/.test(ultimo_aviso.slice(prefijo.length))
    )
      return null
  }
  return {
    ...guia,
    aviso: null,
    mensaje:
      'Los avisos anteriores se han retirado. Actualiza el conector y usa preparar_solicitud. No hay información sobre plazas en esta respuesta.',
  }
}

async function rpc(p) {
  const idValido =
    p?.id == null || typeof p.id === 'string' || (typeof p.id === 'number' && Number.isFinite(p.id))
  const id = idValido ? (p?.id ?? null) : null
  const fallo = (code, message) => json({ jsonrpc: '2.0', id, error: { code, message } })
  if (!p || p.jsonrpc !== '2.0' || typeof p.method !== 'string' || !idValido)
    return fallo(-32600, 'Petición inválida')
  if (p.id === undefined) return new Response(null, { status: 202 })
  let result
  switch (p.method) {
    case 'initialize': {
      const v = p.params?.protocolVersion
      result = {
        protocolVersion: protocolos.includes(v) ? v : protocolos[0],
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
      const name = p.params?.name
      const herramientas = {
        preparar_solicitud: preparar,
        contar_citas_visibles: contar,
        buscar_cita_automatica: vigilar,
        consultar_avisos: anterior,
      }
      const usar =
        typeof name === 'string' && Object.hasOwn(herramientas, name) ? herramientas[name] : null
      if (!usar) return fallo(-32602, 'Herramienta desconocida')
      const data = usar(p.params.arguments === undefined ? {} : p.params.arguments)
      const salida = data || {
        ...C.recuento(),
        reserva_confirmada: false,
        error: 'parametros_invalidos',
        mensaje: invalido.error,
      }
      result = {
        content: [{ type: 'text', text: JSON.stringify(salida) }],
        structuredContent: salida,
        isError: !data,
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
  '/app.js',
  '/style.css',
  '/icon.svg',
  '/manresa.svg',
  '/catalogo.js',
  '/extension/catalogo.js',
  '/citalibre-extension.zip',
])
async function servir(request, env) {
  const asset = await env.ASSETS.fetch(request)
  const headers = new Headers(asset.headers)
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; connect-src 'none'; script-src 'self'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  )
  headers.set('Referrer-Policy', 'no-referrer')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Cache-Control', 'no-cache')
  if (new URL(request.url).pathname.endsWith('.zip'))
    headers.set('Content-Disposition', 'attachment; filename="citalibre-extension.zip"')
  return new Response(asset.body, { status: asset.status, headers })
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url),
      path = u.pathname.replace(/\/$/, '') || '/'
    if (assets.has(path) && ['GET', 'HEAD'].includes(request.method)) return servir(request, env)
    if (
      !['/mcp', '/recuento', '/solicitud', '/busqueda', '/avisos', '/openapi.json'].includes(path)
    )
      return json({ error: 'Ruta no encontrada' }, 404)
    // Los clientes de servidor no suelen incluir Origin. Para acceso directo
    // desde el navegador de Muse solo se permite su origen exacto, sin cookies.
    const origin = request.headers.get('Origin')
    if (origin === null || origin === u.origin) return api(request, u, path)
    if (origin !== 'https://muse.ai') return json({ error: 'Origen no admitido' }, 403)
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': path === '/mcp' || path === '/recuento' ? 'POST' : 'GET',
          'Access-Control-Allow-Headers':
            'Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID',
          'Access-Control-Max-Age': '600',
        },
      })
    }
    const respuesta = await api(request, u, path)
    for (const [k, v] of Object.entries(cors)) respuesta.headers.set(k, v)
    return respuesta
  },
}

async function api(request, u, path) {
  if (path === '/openapi.json' && request.method === 'GET') return json(openapi(u.origin))
  if (path === '/solicitud' || path === '/avisos' || path === '/busqueda') {
    if (request.method !== 'GET') return json({ error: 'Usa GET' }, 405, { Allow: 'GET' })
    const p = Object.fromEntries(u.searchParams)
    if (Object.keys(p).length !== u.searchParams.size) return json(invalido, 400)
    if (path === '/busqueda' && p.cada_minutos !== undefined) {
      if (!/^\d{1,3}$/.test(p.cada_minutos)) return json(invalido, 400)
      p.cada_minutos = Number(p.cada_minutos)
    }
    const data = {
      '/avisos': anterior,
      '/busqueda': vigilar,
      '/solicitud': preparar,
    }[path](p)
    return data ? json(data) : json(invalido, 400)
  }
  if (path === '/mcp' || path === '/recuento') {
    const protocolo = request.headers.get('MCP-Protocol-Version')
    if (path === '/mcp' && protocolo !== null && !protocolos.includes(protocolo))
      return json({ error: 'Versión de MCP no admitida' }, 400)
    if (request.method !== 'POST')
      return json({ error: 'Usa POST con JSON. La guía está en la portada.' }, 405, {
        Allow: 'POST',
      })
    if (u.search) return json(invalido, 400)
    if (!/^application\/json\s*(?:;|$)/i.test(request.headers.get('content-type') || ''))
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
        {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'JSON inválido' },
        },
        400,
      )
    }
    if (path === '/mcp') return rpc(obj)
    const data = contar(obj)
    return data ? json(data) : json(invalido, 400)
  }
  return json({ error: 'Usa GET' }, 405, { Allow: 'GET' })
}
