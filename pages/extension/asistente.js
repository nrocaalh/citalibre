// Sin consultas de red, envíos, clics simulados ni lectura de campos de identificación.
;(async () => {
  const C = globalThis.CitaLocal
  if (
    location.origin !== new URL(C.sede).origin ||
    !/^\/icp(?:plus(?:tie[bm]?)?|co)\//i.test(location.pathname)
  )
    return
  const fragmento = C.leer(location.href) ? location.hash : ''
  const cfg = await chrome.runtime.sendMessage({ accion: 'iniciar', fragmento }).catch(() => null)
  if (!cfg || cfg.fin <= Date.now()) return
  const path = location.pathname.split(';')[0].split('/').pop()
  const inicial = path === 'index.html'
  const catalogo = ['citar', 'selectSede'].includes(path)
  const resultados =
    /^ac/i.test(path) &&
    !/^ac(?:Info|Entrada|ValidarEntrada|Confirm|Anul|Justificante|Consultar|Imprimir|Cancelar|Modificar|Resumen|Fin)/i.test(
      path,
    )
  const visible = (e) =>
    !!e &&
    !!e.getClientRects().length &&
    !e.closest('[hidden],[aria-hidden="true"],[inert]') &&
    !['hidden', 'collapse'].includes(getComputedStyle(e).visibility) &&
    getComputedStyle(e).display !== 'none' &&
    getComputedStyle(e).opacity !== '0'
  const items = (elements) =>
    Array.from(elements)
      .filter(visible)
      .flatMap((select) =>
        [...select.options].map((opt) => ({
          label: opt.label,
          disabled: !!(
            select.matches(':disabled') ||
            select.closest('[aria-disabled="true"]') ||
            getComputedStyle(opt).display === 'none' ||
            getComputedStyle(opt).visibility === 'hidden' ||
            opt.closest('[hidden],[aria-hidden="true"],[aria-disabled="true"]') ||
            opt.disabled ||
            opt.hidden ||
            opt.parentElement?.disabled
          ),
          select,
          index: opt.index,
        })),
      )
  // No se envían eventos change, que en algunas oficinas recargan la página.
  function marcar(options, tipo) {
    const elegido = C.elegir(options, cfg, tipo)
    if (!elegido) return false
    const actuales = options.filter(
      (o) => o.select.selectedIndex === o.index && !o.disabled && o.index > 0,
    )
    if (actuales.some((o) => o !== elegido)) return false
    elegido.select.selectedIndex = elegido.index
    return elegido.select.selectedIndex === elegido.index
  }
  const mensaje =
    {
      acInfo: 'Lee los requisitos y elige una de las formas de acceso de la sede.',
      acEntrada: 'Introduce tus datos solo en el formulario oficial.',
      acValidarEntrada: 'Pulsa «Solicitar cita» en la sede para continuar.',
    }[path] ||
    'Sigue los pasos de la sede. Revisa los datos, confirma allí y guarda el justificante.'
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'closed' })
  root.addEventListener('click', (event) => event.stopPropagation())
  const css = document.createElement('style')
  css.textContent = `
    :host {all:initial; display:block;position:relative;z-index:1}
    section{font:14px/1.45 system-ui,sans-serif;background:#f0faf7;color:#12383a;border-bottom:1px solid #86bfb0;padding:12px clamp(14px,4vw,70px);display:flex;align-items:center;gap:12px;flex-wrap:wrap}
    strong {display:block;font-weight:650;font-size:15px} small{display:block;color:#2d5a5c;font-size:12px}
    div {flex:1;min-width:195px} span {font-weight:600;color:#005d50}
    button{font:inherit;background:white;color:#18494e;border:1px solid #77aaa1;border-radius:6px;padding:5px 10px;cursor:pointer}
    button:focus-visible{outline:3px solid #152f59}
    section.aviso{background:#fff1cd;border-color:#d39715}
    @media print {:host{display:none}}
  `
  const barra = document.createElement('section'),
    caja = document.createElement('div')
  const tag = document.createElement('small'),
    titulo = document.createElement('strong'),
    texto = document.createElement('p')
  tag.textContent = 'CitaLibre · Asistente independiente'
  titulo.textContent = (cfg.municipio || cfg.provincia) + '  /  ' + C.tramites[cfg.tramite][0]
  texto.style.margin = '2px 0'
  texto.setAttribute('role', 'status')
  texto.textContent = mensaje
  const hora = document.createElement('span'),
    cerrar = document.createElement('button')
  cerrar.textContent = 'Desactivar'
  cerrar.type = 'button'
  const copiar = document.createElement('button')
  copiar.type = 'button'
  copiar.textContent = 'Copiar horarios para Muse'
  copiar.hidden = true
  let resumen = ''
  copiar.addEventListener('click', async () => {
    if (!resumen) return
    try {
      await navigator.clipboard.writeText(resumen)
      copiar.textContent = 'Copiado para Muse'
    } catch {
      copiar.textContent = 'Copia solo las fechas y horas de la sede'
    }
  })
  caja.append(tag, titulo, texto)
  barra.append(caja, hora, copiar, cerrar)
  root.append(css, barra)
  document.body.prepend(host)
  let reloj, observador, pendiente, expirar
  function fin() {
    clearTimeout(reloj)
    clearTimeout(pendiente)
    clearTimeout(expirar)
    observador?.disconnect()
    resumen = ''
    host.remove()
    chrome.runtime.sendMessage('fin').catch(() => {})
  }
  cerrar.addEventListener('click', fin)
  expirar = setTimeout(fin, Math.max(0, cfg.fin - Date.now()))
  function contar() {
    const s = Math.ceil((cfg.hora - Date.now()) / 1000)
    if (s <= 0) {
      hora.textContent = 'Hora prevista · revisa la sede'
      barra.classList.add('aviso')
      return
    }
    hora.textContent = 'Aviso en ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
    reloj = setTimeout(contar, 1000)
  }
  if (cfg.hora) contar()
  // La sede puede incorporar los controles después de document_idle.
  // Se respeta cualquier cambio posterior hecho por la persona.
  const revisados = new WeakSet()
  function seleccionarUnaVez(opciones, tipo) {
    const elegido = C.elegir(opciones, cfg, tipo)
    if (!elegido) return false
    if (revisados.has(elegido.select)) return elegido.select.selectedIndex === elegido.index
    revisados.add(elegido.select)
    // Si hay efectos al cambiar de opción, la selección debe hacerse en el control nativo.
    if (elegido.select.hasAttribute('onchange'))
      return elegido.select.selectedIndex === elegido.index
    return marcar(opciones, tipo)
  }

  function orientar() {
    if (inicial) {
      const elegido = seleccionarUnaVez(
        items(document.querySelectorAll('select#form')),
        'provincia',
      )
      texto.textContent = elegido
        ? 'Provincia preseleccionada. Revísala y pulsa «Aceptar».'
        : 'Selecciona ' + cfg.provincia + ' y pulsa «Aceptar».'
      return
    }
    const p = document.querySelector('input#prov_selecc[readonly][disabled]')
    const provinciaActual = p?.getAttribute('value')
    if (provinciaActual && C.provincia(provinciaActual) !== cfg.provincia) {
      texto.textContent =
        'La provincia de la sede es distinta de tu preferencia. Revisa la selección antes de seguir.'
      return
    }
    const oficinas = items(document.querySelectorAll('select#sede'))
    let pista = ''
    if (cfg.municipio && oficinas.length) {
      const buscar = ' ' + C.normal(cfg.municipio) + ' '
      const candidatas = oficinas.filter(
        (o) => !o.disabled && (' ' + C.normal(o.label) + ' ').includes(buscar),
      )
      pista =
        candidatas.length === 1
          ? 'En «Oficina», busca «' + candidatas[0].label + '». '
          : candidatas.length
            ? 'Hay varias coincidencias con ' + cfg.municipio + '. Revisa la dirección. '
            : 'No encuentro ' +
              cfg.municipio +
              ' en este desplegable. Revisa las oficinas de la sede. '
    }
    const opciones = items(
      document.querySelectorAll('select[id^="tramiteGrupo"],select[name^="tramiteGrupo"]'),
    )
    const elegido = seleccionarUnaVez(opciones, 'tramite')
    const coincidencia = C.elegir(opciones, cfg, 'tramite')
    const extra = [...document.querySelectorAll('#divSubTramites,#divMensajesTramite')].some(
      (e) => visible(e) && e.textContent.trim(),
    )
    texto.textContent =
      pista +
      (elegido
        ? 'Trámite preseleccionado. Revisa tu elección antes de aceptar.'
        : coincidencia
          ? 'En el desplegable elige «' + coincidencia.label + '».'
          : 'Elige el trámite en los desplegables de la sede.') +
      (extra ? ' Revisa también los avisos y las opciones adicionales.' : '')
  }
  const textoVisible = (e) => e?.innerText ?? e?.textContent ?? ''
  function etiqueta(radio) {
    const fila = radio.closest('tr')
    const celdas = fila ? [...fila.cells].filter(visible).map(textoVisible).join(' ') : ''
    if (/\d{1,2}[/.-]\d{1,2}[/.-]\d{4}/.test(celdas)) return celdas
    return (
      [...(radio.labels || [])].filter(visible).map(textoVisible).join(' ') ||
      radio.getAttribute('aria-label') ||
      ''
    )
  }
  function comprobar() {
    // Solo se leen avisos y etiquetas de controles. Se ignoran valores, cookies y URLs de sesión.
    const avisos = Array.from(
      document.querySelectorAll(
        '[role="alert"],.mf-msg,.mensaje,.alert,.error,#mensaje,#mensajes,#avisos,main p,#wrap p,#mainWindow p',
      ),
    )
      .filter(visible)
      .map(textoVisible)
    const bloqueada = [
      ...document.querySelectorAll(
        'iframe[src*="captcha" i],.g-recaptcha,[id*="captcha" i],input[type="password"],[aria-busy="true"]',
      ),
    ].some(visible)
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'))
      .filter(visible)
      .map((r) => ({
        disabled: r.matches(':disabled') || !!r.closest('[aria-disabled="true"]'),
        label: etiqueta(r),
      }))
    const desplegables = items(
      document.querySelectorAll('select[id*="cita" i],select[name*="cita" i]'),
    ).filter(
      (o) => o.label.trim() && !/^(?:seleccion|elija|escoja|despliega)/.test(C.normal(o.label)),
    )
    const opciones = radios.concat(desplegables)
    const datos = bloqueada ? C.recuento() : C.analizar({ avisos, opciones })
    const n = datos.citas_visibles
    const t =
      n === null
        ? 'Comprueba el resultado en la sede. No se han podido contar los horarios.'
        : n === 0
          ? 'La sede indica que no hay citas en esta consulta. 0 horarios visibles.'
          : (n === 1 ? 'Hay 1 horario visible.' : 'Hay ' + n + ' horarios visibles.') +
            ' La sede puede mostrar solo los primeros. Elige y confirma allí.'
    if (texto.textContent !== t) texto.textContent = t
    const nuevo = C.paraMuse(datos)
    if (nuevo !== resumen) {
      resumen = nuevo
      copiar.hidden = !resumen
      copiar.textContent = n === 0 ? 'Copiar resultado para Muse' : 'Copiar horarios para Muse'
    }
    if (!cfg.hora) barra.classList.toggle('aviso', n > 0)
  }
  if (resultados || inicial || catalogo) {
    const actualizar = resultados ? comprobar : orientar
    actualizar()
    observador = new MutationObserver(() => {
      clearTimeout(pendiente)
      pendiente = setTimeout(actualizar, 160)
    })
    observador.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        'disabled',
        'hidden',
        'style',
        'class',
        'aria-hidden',
        'aria-disabled',
        'aria-busy',
        'inert',
      ],
    })
  }
})()
