import { oficinas, provincia, slug, tramites, sede } from './catalogo.js'

const minuto = 60000
const ventana = 60 * minuto
const fechaLocal = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function validar(ok) {
  if (!ok) throw Error('Formato o fecha de la fuente no reconocidos')
}

function codigo(nombre) {
  return Object.keys(tramites).find((k) => tramites[k].etiquetas.includes(nombre.trim()))
}

// Los horarios de HayCita son peninsulares. Comprobamos la vuelta a la hora local
// para no inventar una hora en el salto de marzo. En octubre preferimos la más antigua.
function instanteMadrid(valor) {
  validar(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(valor))
  for (const offset of ['+02:00', '+01:00']) {
    const ms = Date.parse(valor.replace(' ', 'T') + offset)
    if (Number.isFinite(ms) && fechaLocal.format(ms) === valor) return ms
  }
  throw Error('Hora peninsular inválida')
}

export function leerHayCita(texto) {
  const [cabecera, ...filas] = texto.trim().split(/\r?\n/)
  validar(
    cabecera.startsWith(
      'provincia,codigo_provincia,tramite,codigo_tramite,ultima_apertura_hora_peninsular,',
    ) && cabecera.endsWith(',fecha_dato,licencia,fuente'),
  )
  const registros = []
  const vistos = new Set()
  let fecha
  for (const linea of filas) {
    if (!linea.startsWith('Barcelona,8,')) continue
    // Los campos intermedios pueden contener comas. Solo se usan los cinco
    // primeros y los tres últimos del formato atribuido al proveedor.
    const campos = linea.split(',')
    const tramite = Object.keys(tramites).find((k) => tramites[k].codigo === campos[3])
    if (!tramite) continue
    validar(campos.length >= 11 && codigo(campos[2]) === tramite && !vistos.has(tramite))
    validar(campos.at(-2) === 'CC BY 4.0' && campos.at(-1) === 'HayCita (https://haycita.es/datos)')
    validar(/^\d{4}-\d\d-\d\d$/.test(campos.at(-3)) && (!fecha || fecha === campos.at(-3)))
    vistos.add(tramite)
    fecha = campos.at(-3)
    if (campos[4]) {
      validar(campos[4].slice(0, 10) <= fecha)
      registros.push({ tramite, ms: instanteMadrid(campos[4]), municipio: provincia, oficinas: [] })
    }
  }
  validar(vistos.size > 0)
  return { registros, fecha, tramites: [...vistos] }
}

// CitaEx desglosa las huellas por oficina. Los agregados de TIE no
// distinguen la recogida de otros trámites, así que no los tratamos como recogida.
const tiposCitaEx = { huellas: 'huellas', nie: 'nie', regreso: 'regreso' }

function horaCitaEx(dato) {
  validar(Number.isSafeInteger(dato.count) && dato.count > 0)
  validar(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(dato.last))
  const iso = dato.last.replace(' ', 'T') + '.000Z'
  const ms = Date.parse(iso)
  validar(Number.isFinite(ms) && new Date(ms).toISOString() === iso)
  return ms
}

export function leerCitaEx(texto) {
  const { success, data } = JSON.parse(texto)
  validar(
    success === true &&
      data?.hours_tz?.hours === 'UTC' &&
      data.hours_tz.hours_local === 'Europe/Madrid',
  )
  validar(/^\d{4}-\d\d-\d\d$/.test(data.updated))
  const tabla = data.alerts?.barcelona?.tramites
  validar(tabla && typeof tabla === 'object' && !Array.isArray(tabla))
  const registros = []
  const cubiertos = []
  for (const [tramite, campo] of Object.entries(tiposCitaEx)) {
    const entrada = tabla[campo]
    if (!entrada) continue
    const ms = horaCitaEx(entrada)
    const lugares = []
    validar(
      entrada.offices && typeof entrada.offices === 'object' && !Array.isArray(entrada.offices),
    )
    for (const [direccion, observacion] of Object.entries(entrada.offices)) {
      // La localidad es el último campo, no el nombre de la calle.
      const zona = direccion.split(',').at(-1).trim()
      const lugar = oficinas.find((n) => slug(n) === slug(zona))
      if (!lugar || !direccion.startsWith('CNP ') || !direccion.includes(',')) continue
      const local = horaCitaEx(observacion)
      validar(local <= ms && observacion.count <= entrada.count)
      registros.push({ tramite, ms: local, municipio: lugar, oficinas: [lugar] })
      if (local === ms) lugares.push(lugar)
    }
    registros.push({ tramite, ms, municipio: provincia, oficinas: [...new Set(lugares)] })
    cubiertos.push(tramite)
  }
  validar(cubiertos.length > 0)
  return { registros, fecha: data.updated, tramites: cubiertos }
}

// La caché comparte los resultados entre trámites y no almacena datos de usuario.
async function obtener(fuente, origen, ctx) {
  const cache = globalThis.caches?.default
  const key = origen + '/_datos/v2/' + fuente.clave
  try {
    const guardado = await cache?.match(key)
    if (guardado) return await guardado.json()
  } catch {
    /* La caché es opcional. */
  }
  const r = await fetch(fuente.url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(6000),
    headers: {
      Accept: fuente.formato,
      'User-Agent': 'CitaLibre/1.0 (+https://citalibre.pages.dev/)',
    },
  })
  validar(r.status === 200 && r.headers.get('content-type')?.split(';')[0] === fuente.formato)
  const lector = r.body.getReader()
  const decodificador = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0,
    texto = ''
  for (;;) {
    const { value, done } = await lector.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 600000) {
      await lector.cancel()
      throw Error('Respuesta demasiado grande')
    }
    texto += decodificador.decode(value, { stream: true })
  }
  const datos = fuente.leer(texto + decodificador.decode())
  const ahora = Date.now()
  validar(datos.registros.every((d) => d.ms <= ahora))
  if (datos.fecha) {
    const hoy = fechaLocal.format(ahora).slice(0, 10)
    const ayer = fechaLocal.format(ahora - 86400000).slice(0, 10)
    validar(datos.fecha === hoy || datos.fecha === ayer)
  }
  datos.leido_utc = new Date(ahora).toISOString()
  if (cache && ctx)
    ctx.waitUntil(
      cache
        .put(
          key,
          Response.json(datos, { headers: { 'Cache-Control': 'public, max-age=' + fuente.ttl } }),
        )
        .catch(() => {}),
    )
  return datos
}

const citaEx = {
  nombre: 'CitaEx',
  url: 'https://api.citaex.com/api/availability-index',
  enlace: 'https://citaex.com/disponibilidad-citas',
  atribucion: 'Índice de disponibilidad de citas de extranjería — CitaEx',
  clave: 'citaex',
  formato: 'application/json',
  ttl: 300,
  leer: leerCitaEx,
}
const hayCita = {
  nombre: 'HayCita',
  url: 'https://haycita.es/disponibilidad.csv',
  enlace: 'https://haycita.es/datos',
  atribucion:
    'HayCita · selección de Barcelona, hora convertida desde Europe/Madrid. CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/',
  clave: 'haycita',
  formato: 'text/csv',
  ttl: 600,
  leer: leerHayCita,
}

function resumen(ultimo, municipio, tramite) {
  if (!ultimo) return null
  return {
    id: [slug(municipio), tramite, ultimo.ms].join('-'),
    detectado_utc: new Date(ultimo.ms).toISOString(),
    hora_madrid: fechaLocal.format(ultimo.ms),
    oficinas: ultimo.oficinas,
    fuente: ultimo.nombre,
    enlace: ultimo.enlace,
  }
}

export async function consultar(p, origen, ctx) {
  const { tramite, municipio } = p
  const local = municipio !== provincia
  const fuentes =
    local && tramite === 'huellas'
      ? [citaEx]
      : Object.hasOwn(tiposCitaEx, tramite)
        ? [citaEx, hayCita]
        : [hayCita]
  const respuestas = await Promise.allSettled(fuentes.map((f) => obtener(f, origen, ctx)))
  const ahora = Date.now()
  const registros = []
  const detalle = fuentes.map(({ nombre, enlace, atribucion }, i) => {
    const datos = respuestas[i].value
    if (!datos) console.warn('Fuente no disponible', nombre, respuestas[i].reason?.message)
    const estado = !datos
      ? 'error'
      : datos.tramites.includes(tramite)
        ? 'consultada'
        : 'sin_cobertura'
    if (estado === 'consultada') {
      for (const d of datos.registros) {
        if (d.tramite === tramite && d.ms <= ahora) registros.push({ ...d, nombre, enlace })
      }
    }
    return {
      nombre,
      enlace,
      estado,
      leido_utc: datos?.leido_utc,
      fecha_dato: datos?.fecha,
      atribucion,
    }
  })
  registros.sort((a, b) => b.ms - a.ms)
  const ultimo = registros.find((d) => d.municipio === municipio)
  const provincial = registros.find((d) => d.municipio === provincia)
  const reciente = ultimo && ahora - ultimo.ms < ventana
  const incompleto = detalle.some((f) => f.estado === 'error')
  const error = detalle.every((f) => f.estado === 'error')
  const sinCobertura = local ? !ultimo : detalle.every((f) => f.estado !== 'consultada')
  // El cliente puede devolver el último identificador notificado. Una fuente
  // que se recupere con una observación anterior tampoco dispara un aviso.
  const ultimaHora = p.ultimo_aviso ? Number(p.ultimo_aviso.slice(-13)) : 0
  let estado = 'sin_avisos_recientes'
  if (error) estado = 'fuente_no_disponible'
  else if (sinCobertura) estado = 'sin_desglose'
  else if (reciente) estado = ultimo.ms > ultimaHora ? 'aviso_reciente' : 'sin_novedades'
  else if (incompleto) estado = 'consulta_parcial'
  const deteccion = resumen(ultimo, municipio, tramite)
  const donde = ultimo?.oficinas.length
    ? ultimo.oficinas.join(', ')
    : 'la provincia de Barcelona, sin oficina identificada'
  const mensaje = {
    aviso_reciente:
      ultimo &&
      ultimo.nombre +
        ' detectó citas en ' +
        donde +
        ' el ' +
        deteccion.hora_madrid +
        ' (hora de Madrid). Comprueba ahora si queda alguna en la sede oficial.',
    sin_novedades: 'No hay una detección posterior al último aviso comunicado.',
    sin_desglose: local
      ? 'Las fuentes no identifican una oficina en ' +
        municipio +
        ' para este trámite. Pregunta si también sirven los avisos de toda la provincia de Barcelona.'
      : 'Las fuentes no ofrecen datos para este trámite.',
    sin_avisos_recientes:
      'No encontramos avisos de la última hora. Puede haber citas que las fuentes no hayan detectado.',
    consulta_parcial:
      'No hay avisos recientes en los datos consultados. Falta información de una fuente.',
    fuente_no_disponible:
      'No hemos podido comprobar los avisos. Prueba más tarde o consulta la sede oficial.',
  }[estado]
  return {
    provincia: p.provincia,
    municipio,
    tramite,
    nombre_tramite: tramites[tramite].nombre,
    estado,
    mensaje,
    aviso: estado === 'aviso_reciente' ? deteccion : null,
    ultima_deteccion: deteccion,
    contexto_provincial: local && !ultimo ? resumen(provincial, provincia, tramite) : undefined,
    consulta_utc: new Date(ahora).toISOString(),
    fuentes: detalle,
    sede_oficial: sede,
    disponibilidad_confirmada: false,
    nota: 'Las detecciones son de terceros y pueden llegar con retraso. La fecha es la de detección, no la de la cita. Solo la sede confirma los huecos. Esta consulta no programa avisos ni reserva citas.',
  }
}
