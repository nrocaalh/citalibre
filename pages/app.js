const $ = (id) => document.getElementById(id)
const opcion = (name) => document.querySelector('input[name="' + name + '"]:checked').value
const estados = { pendiente: 'Pendiente', aviso_simulado: 'Aviso simulado', caducado: 'Caducado' }
let url,
  timer,
  run = 0

async function comprobar() {
  const actual = ++run
  clearTimeout(timer)
  try {
    const r = await fetch(url, { cache: 'no-store' })
    const data = await r.json()
    if (actual !== run) return
    if (!r.ok || data.demo !== true || !data.codigo || !Object.hasOwn(estados, data.estado))
      throw Error()
    $('code').textContent = data.codigo
    $('state').textContent = estados[data.estado]
    $('state').dataset.status = data.estado
    const desde = Number(url.searchParams.get('desde'))
    const ahora = Date.parse(data.consulta_utc) / 1000
    $('info').textContent = {
      pendiente: 'El código cambiará cuando aparezca el aviso.',
      aviso_simulado: 'Compara este código con el que te devuelva Muse.',
      caducado: 'Pulsa «Nueva prueba» para volver a empezar.',
    }[data.estado]
    if (desde && data.estado !== 'caducado') {
      const cambio = data.estado === 'pendiente' ? desde : desde + 600
      const texto = data.estado === 'pendiente' ? ' Se activa a las ' : ' Caduca a las '
      $('info').textContent +=
        texto + new Date(cambio * 1000).toLocaleTimeString('es-ES') + ' (hora local).'
      timer = setTimeout(comprobar, Math.max(1, cambio - ahora + 1) * 1000)
    }
  } catch {
    if (actual !== run) return
    $('state').textContent = ''
    $('code').textContent = 'Sin conexión'
    $('info').textContent =
      'No se pudo consultar /avisos. Comprueba el despliegue y pulsa «Comprobar».'
  }
}

function iniciar() {
  const esMcp = opcion('mode') === 'mcp'
  $('connection').hidden = !esMcp
  $('web-guide').hidden = esMcp
  $('feedback').textContent = ''
  $('url-feedback').textContent = 'Usa Streamable HTTP sin autenticación.'
  const prueba = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  const delay = Number(opcion('delay'))
  const args = {
    provincia: 'Barcelona',
    municipio: 'Manresa',
    tramite: $('service').value,
    prueba,
    desde: delay ? Math.floor(Date.now() / 1000) + delay : 0,
  }
  url = new URL('/avisos', location.href)
  url.search = new URLSearchParams(args)
  const mcp = location.origin + '/mcp'
  const intro = esMcp
    ? 'Usa el conector MCP de CitaLibre (' +
      mcp +
      '). Llama a consultar_avisos con estos argumentos exactos.\n' +
      JSON.stringify(args)
    : 'Abre este enlace público y lee el JSON.\n' + url.href
  const futuro = delay
    ? ' Si está pendiente, repite la consulta una sola vez dentro de 4 minutos y avísame del resultado. Si no puedes programarla, dímelo.'
    : ''
  $('prompt').textContent =
    intro +
    '\n\nEs una simulación. Devuélveme el estado y el código exactos. Si no puedes consultar los datos, dímelo.' +
    futuro
  $('endpoint').value = mcp
  $('link').href = url.href
  $('guide').textContent = delay
    ? 'La cuenta atrás ya ha empezado. El aviso durará 10 minutos. Deja esta página abierta para comparar los códigos.'
    : 'El aviso está disponible de inmediato y no caduca.'
  $('code').textContent = '…'
  $('state').textContent = ''
  $('info').textContent = ''
  comprobar()
}

async function copiar(texto, destino, mensaje) {
  const prueba = url
  try {
    await navigator.clipboard.writeText(texto)
    if (prueba === url) $(destino).textContent = mensaje
  } catch {
    if (prueba === url) $(destino).textContent = 'Selecciona el texto y cópialo manualmente.'
  }
}

document
  .querySelectorAll('input[type="radio"], select')
  .forEach((control) => (control.onchange = iniciar))
$('reset').onclick = iniciar
$('check').onclick = comprobar
$('copy').onclick = () =>
  copiar($('prompt').textContent, 'feedback', 'Mensaje copiado. Pégalo en el chat con Muse.')
$('copy-url').onclick = () =>
  copiar($('endpoint').value, 'url-feedback', 'URL copiada. Añádela como conector en Muse.')
$('endpoint').onclick = () => $('endpoint').select()
iniciar()
