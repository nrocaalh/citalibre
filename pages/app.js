import { oficinas, provincia, tramites, elegir } from './catalogo.js'

const $ = (id) => document.getElementById(id)
const hora = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  hour: '2-digit',
  minute: '2-digit',
})
const fecha = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  dateStyle: 'medium',
  timeStyle: 'short',
})
const estados = {
  aviso_reciente: 'Aviso reciente',
  sin_avisos_recientes: 'Sin avisos recientes',
  fuente_no_disponible: 'No se pudo consultar',
  consulta_parcial: 'Consulta parcial',
  sin_desglose: 'Sin datos para esta oficina',
}
const frases = {
  nie: 'para pedir el NIE',
  huellas: 'para la toma de huellas de la TIE',
  recogida: 'para recoger la TIE',
  ue: 'para el certificado de registro de ciudadano de la UE',
  regreso: 'para la autorización de regreso',
}
let solicitud, caducidad

function mensaje() {
  const seguimiento = document.querySelector('input[name="mode"]:checked').value === 'seguimiento'
  const lugar = $('place').value
  const zona = lugar === provincia ? 'la provincia de Barcelona' : lugar + ' (Barcelona)'
  const peticion = 'citas ' + frases[$('service').value] + ' en ' + zona
  const tarea = seguimiento
    ? 'Muse, busca en CitaLibre ' +
      peticion +
      '. Mira ahora y cada 15 minutos durante 24 horas. Avísame solo de novedades de la última hora. Confírmame si lo has programado.'
    : 'Muse, ¿ha detectado CitaLibre ' + peticion + ' en la última hora?'
  const limitado = lugar !== provincia && $('service').value !== 'huellas'
  $('prompt').textContent = limitado
    ? 'Muse, busco ' +
      peticion +
      '. Si no hay datos para esta oficina, dime cómo comprobarlo en la sede oficial.\n\n' +
      $('link').href
    : tarea +
      ' Incluye hora, fuente y enlace oficial. Usa el conector o consulta este enlace.\n\n' +
      $('link').href
  $('feedback').textContent = ''
  $('open-muse').hidden = true
  $('guide').textContent = limitado
    ? 'Elige toda la provincia para pedir avisos de este trámite.'
    : seguimiento
      ? 'Pega el mensaje en el chat. El seguimiento solo estará activo si Muse te confirma que lo ha programado.'
      : 'Pega el mensaje en el chat de Muse para hacer una sola consulta.'
}

function mostrarFuentes(datos) {
  const contenedor = $('sources')
  contenedor.replaceChildren()
  for (const f of datos.fuentes) {
    const enlace = document.createElement('a')
    enlace.href = f.enlace
    enlace.textContent = f.nombre
    enlace.target = '_blank'
    enlace.rel = 'noopener noreferrer'
    const linea = document.createElement('span')
    const detalle =
      f.estado === 'consultada'
        ? ' · consultada a las ' + hora.format(new Date(f.leido_utc)) + ' h'
        : f.estado === 'error'
          ? ' · no disponible'
          : ' · sin datos para este trámite'
    linea.append(
      enlace,
      detalle + (f.fecha_dato ? ' · datos del ' + f.fecha_dato.split('-').reverse().join('/') : ''),
    )
    contenedor.append(linea)
  }
}

async function comprobar() {
  clearTimeout(caducidad)
  solicitud?.abort()
  const peticion = new AbortController()
  solicitud = peticion
  $('check').disabled = true
  $('state').textContent = 'Consultando avisos…'
  $('state').dataset.status = ''
  $('info').textContent = ''
  $('history').hidden = true
  $('ampliar').hidden = true
  $('sources').replaceChildren()
  try {
    const r = await fetch($('link').href, { cache: 'no-store', signal: peticion.signal })
    const d = await r.json()
    if (solicitud !== peticion) return
    if (
      !Object.hasOwn(estados, d.estado) ||
      d.tramite !== $('service').value ||
      d.municipio !== $('place').value
    )
      throw Error()
    $('state').textContent = estados[d.estado]
    $('state').dataset.status = d.estado
    $('ampliar').hidden = d.estado !== 'sin_desglose' || d.municipio === provincia
    $('info').textContent = d.aviso
      ? d.aviso.fuente +
        ' detectó citas en ' +
        (d.aviso.oficinas.join(', ') || 'la provincia, sin indicar oficina') +
        ' a las ' +
        hora.format(new Date(d.aviso.detectado_utc)) +
        ' h. Comprueba si queda alguna.'
      : d.estado === 'sin_desglose' && d.municipio !== provincia
        ? 'No tenemos datos de este trámite en ' +
          d.municipio +
          '. Puedes ampliar la búsqueda a toda la provincia.'
        : d.mensaje
    if (!d.aviso && d.ultima_deteccion) {
      $('history').hidden = false
      $('history').textContent =
        'Última detección publicada por ' +
        d.ultima_deteccion.fuente +
        ' el ' +
        fecha.format(new Date(d.ultima_deteccion.detectado_utc)) +
        '.'
    }
    mostrarFuentes(d)
    // Una pestaña en reposo no debe presentar como reciente un aviso caducado.
    if (d.aviso) {
      const duracion = Date.parse(d.aviso.detectado_utc) + 3600000 - Date.parse(d.consulta_utc)
      caducidad = setTimeout(
        () => {
          $('state').textContent = 'Aviso anterior'
          $('state').dataset.status = ''
          $('info').textContent =
            'Ha pasado más de una hora desde la detección. Pulsa Actualizar para comprobar las novedades.'
        },
        Math.max(0, duracion),
      )
    }
  } catch {
    if (solicitud !== peticion) return
    $('state').textContent = 'Consulta interrumpida'
    $('info').textContent =
      'Revisa tu conexión y pulsa Actualizar. También puedes abrir la sede oficial.'
  } finally {
    if (solicitud === peticion) $('check').disabled = false
  }
}

function cambiar() {
  const lugar = $('place').value
  const tramite = $('service').value
  $('scope').textContent =
    tramite === 'huellas'
      ? 'Puedes buscar en un municipio o en toda la provincia.'
      : 'Las fuentes no indican la oficina para este trámite. Comprueba en la sede si hay citas en ' +
        (lugar === provincia ? 'tu municipio' : lugar) +
        '.'
  const url = new URL('/avisos', location.origin)
  url.search = new URLSearchParams(
    lugar === provincia ? { tramite } : { municipio: lugar, tramite },
  )
  $('link').href = url.href
  history.replaceState(null, '', '/' + url.search)
  mensaje()
  comprobar()
}

async function copiar(texto, destino, confirmacion) {
  try {
    await navigator.clipboard.writeText(texto)
    $(destino).textContent = confirmacion
    if (destino === 'feedback') $('open-muse').hidden = false
  } catch {
    $(destino).textContent = 'Selecciona el texto y cópialo manualmente.'
  }
}

for (const [id, t] of Object.entries(tramites)) $('service').add(new Option(t.nombre, id))
function ajustarZona(lugar) {
  const local = $('service').value === 'huellas'
  const zonas = local ? [provincia, ...oficinas] : [...new Set([provincia, lugar])]
  $('place').replaceChildren(
    ...zonas.map((n) => new Option(n === 'Barcelona' ? 'Barcelona ciudad' : n, n)),
  )
  $('place').value = lugar
  $('place').disabled = zonas.length === 1
}
const inicial = elegir(Object.fromEntries(new URLSearchParams(location.search))) || elegir({})
$('service').value = inicial.tramite
ajustarZona(inicial.municipio)
$('endpoint').value = location.origin + '/mcp'
$('place').onchange = cambiar
$('service').onchange = () => {
  ajustarZona($('service').value === 'huellas' ? 'Manresa' : provincia)
  cambiar()
}
$('ampliar').onclick = () => {
  ajustarZona(provincia)
  cambiar()
}
document.querySelectorAll('input[name="mode"]').forEach((el) => (el.onchange = mensaje))
$('check').onclick = comprobar
$('copy').onclick = () =>
  copiar($('prompt').textContent, 'feedback', 'Mensaje copiado. Pégalo en Muse.')
$('copy-setup').onclick = () =>
  copiar(
    'Muse, añade CitaLibre como conector personalizado de solo lectura para consultar avisos de Extranjería. Usa MCP por Streamable HTTP sin autenticación en ' +
      $('endpoint').value +
      '. Si necesitas la descripción de la API, está en ' +
      location.origin +
      '/openapi.json',
    'url-feedback',
    'Solicitud copiada. Pégala en el chat con Muse.',
  )
$('copy-url').onclick = () => copiar($('endpoint').value, 'url-feedback', 'Dirección copiada.')
$('endpoint').onclick = () => $('endpoint').select()
cambiar()
