;(() => {
  if (
    window !== window.top ||
    location.origin !== new URL(CitaLocal.sede).origin ||
    chrome.extension.inIncognitoContext !== false
  )
    return

  const proteccion = [
    'iframe,[data-sitekey],[src*="captcha" i],[src*="turnstile" i],[src*="challenges.cloudflare.com" i]',
    '[class*="captcha" i],[class*="turnstile" i],[id*="turnstile" i],[name*="turnstile" i]',
    ':is([id*="captcha" i],[name*="captcha" i]):not(input[type="hidden"]#alert_captcha[name="alert_captcha"])',
    '[autocomplete~="one-time-code" i],[id*="otp" i],[name*="otp" i],[id*="sms" i],[name*="sms" i]',
    '[id*="codigoverificacion" i],[name*="codigoverificacion" i],textarea,[contenteditable="true"]',
    'input:not([type="hidden"],[type="button"],[type="submit"],[type="reset"],#prov_selecc[readonly][disabled])',
    '#txtIdCitado,#txtDesCitado,#txtTelefonoCitado,#emailUNO,#btnConfirmar,#chkTotal',
    'select[id*="cita" i],select[name*="cita" i],dialog[open],[role*="dialog" i],[aria-modal="true"]',
    '[aria-busy="true"],[name="rdbCita"]',
  ].join(',')
  const avisos = [
    '[role="alert"],[role="status"],.mf-msg,.mensaje,.alert,.error,.aviso',
    '#mensaje,#mensajes,#aviso,#avisos,#error,#errores',
  ].join(',')

  function visible(control) {
    if (control.closest('[hidden],[aria-hidden="true" i]')) return false
    const [rect] = control.getClientRects()
    if (!rect || rect.width === 0 || rect.height === 0) return false
    for (let nodo = control; nodo; nodo = nodo.parentElement) {
      const estilo = getComputedStyle(nodo)
      if (
        estilo.display === 'none' ||
        estilo.opacity === '0' ||
        estilo.contentVisibility === 'hidden' ||
        ['hidden', 'collapse'].includes(estilo.visibility)
      )
        return false
    }
    return true
  }

  function activo(control) {
    return (
      !control.matches(':disabled') &&
      !control.closest('[inert],[aria-disabled="true" i]') &&
      getComputedStyle(control).pointerEvents !== 'none' &&
      visible(control)
    )
  }

  // La sede deja cajas de error vacías y mensajes ocultos dentro de listas visibles.
  function avisoVisible(caja) {
    const textos = document.createTreeWalker(caja, NodeFilter.SHOW_TEXT)
    for (let nodo = textos.nextNode(); nodo; nodo = textos.nextNode()) {
      if (nodo.data.trim() && visible(nodo.parentElement)) return true
    }
    return false
  }

  function rutaPublica() {
    return /^(\/icp(?:plus(?:tie[bm]?)?|co)\/[a-zA-Z.]+)(?:;jsessionid=[a-zA-Z0-9._-]+)?$/.exec(
      location.pathname,
    )?.[1]
  }

  function leer(ruta) {
    if (!ruta) return 'desconocida'
    if (
      [
        'acInfo', 'acEntrada', 'acValidarEntrada', 'acVerFormulario',
        'acOfertarCita', 'acVerificarCita', 'acGrabarCita', 'salirInicio',
      ].includes(ruta)
    )
      return 'manual'
    let paso, controles
    if (ruta === 'index.html') {
      paso = 'provincia'
      controles = 'select#form'
    } else if (ruta === 'citar' || ruta === 'selectSede') {
      paso = 'tramite'
      controles = 'select[id^="tramiteGrupo"],select[name^="tramiteGrupo"]'
    } else if (ruta === 'acCitar') {
      paso = 'oficina'
      controles = 'select#idSede,select#sede'
    } else return 'desconocida'
    if (document.readyState !== 'complete') return 'desconocida'
    if (document.querySelector(proteccion) || [...document.querySelectorAll(avisos)].some(avisoVisible))
      return 'manual'
    if (![...document.querySelectorAll(controles)].some(activo)) return 'desconocida'
    if (paso === 'tramite' && [...document.querySelectorAll('select#idSede,select#sede')].some(activo))
      return 'oficina_tramite'
    return paso
  }

  function conectar(cambios, area) {
    const name = cambios.consultaPaso?.newValue
    if (area !== 'local' || typeof name !== 'string' || document.prerendering) return
    // Al reanudar una página congelada, Chrome puede entregar avisos que ya caducaron.
    const descubrir = Number(name.split(':')[0])
    if (!Number.isSafeInteger(descubrir) || descubrir <= Date.now()) return
    const ruta = rutaPublica()
    const puerto = chrome.runtime.connect({ name })
    function limpiar() {
      window.removeEventListener('pagehide', cerrar)
      puerto.onMessage.removeListener(responder)
    }
    function cerrar() {
      limpiar()
      puerto.disconnect()
    }
    function responder(orden) {
      if (
        orden?.accion !== 'paso' ||
        Object.keys(orden).length !== 2 ||
        !Number.isSafeInteger(orden.fin) ||
        orden.fin <= Date.now() ||
        ruta !== rutaPublica()
      )
        return cerrar()
      puerto.onMessage.removeListener(responder)
      puerto.postMessage(leer(ruta?.split('/').pop()))
    }
    window.addEventListener('pagehide', cerrar, { once: true })
    puerto.onDisconnect.addListener(() => {
      void chrome.runtime.lastError
      limpiar()
    })
    puerto.onMessage.addListener(responder)
  }
  chrome.storage.onChanged.addListener(conectar)
  window.addEventListener('pagehide', () => chrome.storage.onChanged.removeListener(conectar))
  window.addEventListener('pageshow', (evento) => {
    if (evento.persisted) chrome.storage.onChanged.addListener(conectar)
  })
})()
