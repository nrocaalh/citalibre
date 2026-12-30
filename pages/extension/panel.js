const consultar = document.getElementById('consultar')
const estado = document.getElementById('estado')
const mensajes = {
  provincia: 'Estás en la selección de provincia. Revísala antes de continuar en la sede.',
  tramite: 'Estás en la selección de trámite. Revisa el nombre completo en la sede.',
  oficina_tramite: 'Estás en la selección de oficina y trámite. Revisa ambos antes de continuar.',
  oficina: 'Estás en la selección de oficina. Comprueba la dirección en la sede.',
  manual: 'Continúa en la sede. Lee las instrucciones que aparecen en la pantalla.',
  varias: 'Han respondido varias pestañas de la sede. Deja solo una y vuelve a consultar.',
  sin_pestana: 'No se ha detectado la sede. Comprueba que esté abierta en una pestaña normal.',
  sin_respuesta: 'No hay respuesta. Vuelve a la pestaña de la sede y comprueba si está en pausa.',
  desconocida: 'No se reconoce el paso. Revisa la pantalla de la sede para continuar.',
}

consultar.addEventListener('click', async () => {
  if (consultar.getAttribute('aria-disabled') === 'true') return
  consultar.setAttribute('aria-disabled', 'true')
  estado.textContent = 'Consultando el paso…'
  const duracion = 5000
  const fin = Date.now() + duracion
  let espera
  const limite = new Promise((_resolve, reject) => {
    espera = setTimeout(reject, duracion)
  })
  async function esperar(peticion) {
    const resultado = await Promise.race([peticion, limite])
    if (Date.now() >= fin) throw new Error()
    return resultado
  }
  async function contextoNormal() {
    if (chrome.extension.inIncognitoContext !== false) return false
    const acceso = await esperar(chrome.extension.isAllowedIncognitoAccess())
    if (acceso === false) return true
    if (acceso !== true) return false
    const ventana = await esperar(chrome.windows.getCurrent())
    return ventana?.incognito === false
  }
  try {
    if (!(await contextoNormal())) {
      estado.textContent = 'En incógnito no se puede consultar el paso. Usa una ventana normal.'
      return
    }
    if (Date.now() >= fin) {
      estado.textContent = mensajes.sin_respuesta
      return
    }
    const paso = await esperar(chrome.runtime.sendMessage({ accion: 'consultarPaso' }))
    estado.textContent =
      typeof paso === 'string' && Object.hasOwn(mensajes, paso) ? mensajes[paso] : mensajes.desconocida
  } catch {
    estado.textContent = mensajes.sin_respuesta
  } finally {
    clearTimeout(espera)
    consultar.removeAttribute('aria-disabled')
  }
})
