import { C, lugares, nie, preparar, toda, tramites } from './catalogo.js'

const $ = (id) => document.getElementById(id)
const preferencias = new URLSearchParams(location.search)
const mensajes = {
  nie: 'para la asignación de NIE',
  huellas: 'para la toma de huellas de la TIE',
  recogida: 'para recoger la TIE',
  ue: 'para el certificado de registro de ciudadano de la UE',
  regreso: 'para la autorización de regreso',
  invitacion: 'para la carta de invitación',
  concordancia: 'para el certificado de concordancia',
  otro: 'para otro trámite de Extranjería',
}

for (const id of tramites) $('service').add(new Option(C.tramites[id][0], id))
for (const lugar of lugares) {
  $('place').add(new Option(lugar === 'Barcelona' ? 'Barcelona ciudad' : lugar, lugar))
}
const inicial = (key, valores, defecto) =>
  valores.includes(preferencias.get(key)) ? preferencias.get(key) : defecto
$('service').value = inicial('tramite', tramites, 'nie')
$('place').value = inicial('municipio', lugares, 'Manresa')
$('mode').value = inicial('modo', ['avisar', 'reservar'], 'avisar')
$('endpoint').value = location.origin + '/mcp'
$('requirements').href = nie.requisitos
$('ex15').href = nie.formulario_ex15
$('fee').href = nie.tasa_790_012

function actualizar() {
  const municipio = $('place').value
  const tramite = $('service').value
  const guia = preparar({ municipio, tramite })
  const zona =
    municipio === toda
      ? 'cualquier oficina de la provincia de Barcelona'
      : municipio === 'Barcelona'
        ? 'Barcelona ciudad'
        : municipio + ' (Barcelona)'
  document.querySelector('.official').href = guia.enlace_solicitud
  $('service-step').textContent =
    tramite === 'otro'
      ? 'Elige tu trámite y lee los requisitos.'
      : 'Busca «' + guia.nombre_tramite + '» y lee los requisitos.'
  $('office-step').textContent =
    municipio === toda ? '' : ' en ' + municipio + ' si aparece en la lista'
  $('nie').hidden = tramite !== 'nie'
  const reservar = $('mode').value === 'reservar'
  $('prompt').textContent =
    'Usa CitaLibre (' +
    $('endpoint').value +
    ') y búscame cita ' +
    mensajes[tramite] +
    ' en ' +
    zona +
    '. Revisa la sede oficial cada 15 minutos y ' +
    (reservar
      ? 'en cuanto haya un horario, resérvamelo y avísame. Te autorizo a reservar el primero que salga. '
      : 'avísame en cuanto haya horarios. Yo decidiré si la reservo. ') +
    'Pídeme los datos que necesite la sede.'
  $('setup').textContent =
    'Muse, añade CitaLibre como conector MCP (sin autenticación). Si necesitas la descripción de la API, está en ' +
    location.origin +
    '/openapi.json\n\n' +
    $('prompt').textContent
  $('setup').hidden = true
  $('open-muse').hidden = true
  for (const id of ['feedback', 'setup-feedback', 'url-feedback']) $(id).textContent = ''
  borrar()
}

function cambiar() {
  const params = new URLSearchParams({
    tramite: $('service').value,
    municipio: $('place').value,
    modo: $('mode').value,
  })
  history.replaceState(null, '', location.pathname + '?' + params)
  actualizar()
}

async function copiar(id, estado, aviso) {
  const campo = $(id)
  const texto = campo.value ?? campo.textContent
  if (!texto) return
  try {
    await navigator.clipboard.writeText(texto)
    $(estado).textContent = aviso
    if (id === 'prompt') $('open-muse').hidden = false
  } catch {
    campo.hidden = false
    $(estado).textContent = 'Selecciona el texto y cópialo manualmente.'
    if (id === 'endpoint') campo.select()
  }
}

function limpiarResultado() {
  for (const id of ['state', 'info', 'result-text', 'result-feedback']) $(id).textContent = ''
  $('copy-result').hidden = true
  $('result-text').hidden = true
  $('clear').hidden = !$('slots').value
  $('count').disabled = !$('slots').value.trim()
}

function borrar() {
  $('slots').value = ''
  limpiarResultado()
}

// Nunca se guarda ni se copia el texto original. Solo se conserva el resumen de horarios válidos.
function contar(texto) {
  borrar()
  const datos = C.pegar(texto)
  const n = datos.citas_visibles
  $('clear').hidden = false
  if (n === null) {
    $('state').textContent = 'Sin comprobar'
    $('info').textContent =
      'Copia una fecha y una hora por línea, sin otros datos. Si la sede indica que no hay citas, pega solo ese mensaje.'
    return
  }
  $('state').textContent =
    n === 0
      ? '0 horarios en esta consulta'
      : n === 1
        ? '1 horario distinto'
        : n + ' horarios distintos'
  $('info').textContent =
    n === 0
      ? 'El mensaje que has pegado indica que no hay citas en esta consulta.'
      : 'Según las fechas que has pegado. Elige y confirma tu cita en la sede.'
  $('result-text').textContent = C.paraMuse(datos)
  $('copy-result').hidden = false
}

$('place').addEventListener('change', cambiar)
$('service').addEventListener('change', cambiar)
$('mode').addEventListener('change', cambiar)
$('endpoint').addEventListener('click', () => $('endpoint').select())
$('copy').addEventListener('click', () =>
  copiar('prompt', 'feedback', 'Mensaje copiado. Pégalo en el chat con Muse.'),
)
$('copy-setup').addEventListener('click', () =>
  copiar('setup', 'setup-feedback', 'Solicitud copiada. Pégala en el chat con Muse.'),
)
$('copy-url').addEventListener('click', () =>
  copiar('endpoint', 'url-feedback', 'Dirección copiada.'),
)
$('copy-result').addEventListener('click', () =>
  copiar('result-text', 'result-feedback', 'Resultado copiado. Puedes pegarlo en Muse.'),
)
$('count').addEventListener('click', () => contar($('slots').value))
$('slots').addEventListener('input', limpiarResultado)
$('slots').addEventListener('paste', (e) => {
  if (!e.clipboardData || $('slots').value) return
  e.preventDefault()
  contar(e.clipboardData.getData('text/plain'))
})
$('clear').addEventListener('click', () => {
  borrar()
  $('slots').focus()
})
window.addEventListener('pagehide', borrar)
document.querySelector('.connect').addEventListener('click', () => {
  $('connection').open = true
  $('connection').querySelector('summary').focus()
})
actualizar()
$('app').hidden = false
if (location.hash === '#connection') $('connection').open = true
