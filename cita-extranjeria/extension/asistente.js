// Sin consultas de red, envíos, clics simulados ni lectura de campos de identificación.
;(async () => {
  const C = globalThis.CitaLocal
  if (
    location.origin !== new URL(C.sede).origin ||
    !/^\/icp(?:plus(?:tie[bm]?)?|co)\//i.test(location.pathname)
  )
    return
  const fragmento = /^#cita-local=v1\.\d{1,2}\.[a-z]{2,16}\.(0|\d{13})$/.test(location.hash)
    ? location.hash
    : ''
  const cfg = await chrome.runtime.sendMessage({ accion: 'iniciar', fragmento }).catch(() => null)
  if (!cfg || cfg.fin <= Date.now()) return
  const path = location.pathname.split(';')[0].split('/').pop()
  const inicial = path === 'index.html'
  const catalogo = ['citar', 'selectSede'].includes(path)
  const resultados =
    /^ac/i.test(path) &&
    !/^(?:acInfo|acEntrada|acValidarEntrada|acConfirmar.*|acAnular.*|acJustificante.*|acConsultar.*)$/i.test(
      path,
    )
  const visible = (e) =>
    !!e && !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
  const items = (elements) =>
    Array.from(elements)
      .filter(visible)
      .flatMap((select) =>
        [...select.options].map((opt) => ({
          label: opt.label,
          disabled: !!(
            select.disabled ||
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
  let mensaje = 'Sigue los pasos de la sede. Solo tú puedes solicitar y confirmar la cita.'
  if (inicial) {
    const ok = marcar(items(document.querySelectorAll('select#form')), 'provincia')
    mensaje = ok
      ? 'Provincia preseleccionada. Revísala y pulsa Aceptar.'
      : 'Selecciona tu provincia y pulsa Aceptar.'
  } else if (catalogo) {
    const opts = items(
      document.querySelectorAll('select[id^="tramiteGrupo"],select[name^="tramiteGrupo"]'),
    )
    const ok = marcar(opts, 'tramite')
    mensaje = ok
      ? 'Trámite preseleccionado. Revisa la oficina y el trámite antes de aceptar.'
      : 'Elige el trámite en la sede. No hay una coincidencia única y segura.'
    if (cfg.tramite === 'otro') mensaje = 'Busca tu trámite en los desplegables de la sede.'
  } else if (path === 'acInfo') {
    mensaje = 'Revisa los requisitos de la sede y elige cómo entrar.'
  } else if (path === 'acEntrada') {
    mensaje = 'Introduce tus datos solo en el formulario oficial.'
  } else if (path === 'acValidarEntrada') {
    mensaje = 'Cuando estés listo, pulsa tú «Solicitar cita» en la sede.'
  }
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'closed' })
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
  tag.textContent = 'CITA LOCAL  ·  Asistente independiente'
  titulo.textContent = cfg.provincia + '  /  ' + C.tramites[cfg.tramite][0]
  texto.style.margin = '2px 0'
  texto.setAttribute('role', 'status')
  texto.textContent = mensaje
  const hora = document.createElement('span'),
    cerrar = document.createElement('button')
  cerrar.textContent = 'Desactivar'
  cerrar.type = 'button'
  caja.append(tag, titulo, texto)
  barra.append(caja, hora, cerrar)
  root.append(css, barra)
  document.body.prepend(host)
  let reloj, observador, pendiente, expirar
  function fin() {
    clearTimeout(reloj)
    clearTimeout(pendiente)
    clearTimeout(expirar)
    observador?.disconnect()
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
  let destacado = false
  // En las pantallas de resultados se leen mensajes y opciones visibles, nunca inputs de texto.
  function comprobar() {
    const textoVisible = (e) => e?.innerText ?? e?.textContent ?? ''
    const avisos = Array.from(
      document.querySelectorAll(
        '[role="alert"],.mf-msg,.mensaje,.alert,.error,#mensaje,#mensajes,#avisos,main p,#wrap p',
      ),
    )
      .filter(visible)
      .map(textoVisible)
      .join(' ')
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'))
      .filter(visible)
      .map((r) => ({
        disabled: r.matches(':disabled'),
        label:
          [...(r.labels || [])].map(textoVisible).join(' ') + ' ' + textoVisible(r.closest('tr')),
      }))
    const opciones = radios.concat(
      items(document.querySelectorAll('select[id*="cita" i],select[name*="cita" i]')),
    )
    const result = C.resultado({ aviso: avisos, opciones })
    const t =
      result === 'opciones'
        ? 'Hay opciones con fecha y hora. Compruébalas y confirma en la sede.'
        : result === 'agotadas'
          ? 'La sede indica que no hay citas. No se reintentará.'
          : 'Comprueba el resultado en la sede. No hay una reserva confirmada por el asistente.'
    if (texto.textContent !== t) texto.textContent = t
    if (result === 'opciones' && !destacado) {
      barra.classList.add('aviso')
      destacado = true
      const original = document.title
      document.title = 'Hay horarios · ' + original
      setTimeout(() => {
        if (document.title === 'Hay horarios · ' + original) document.title = original
      }, 15000)
    }
  }
  if (resultados) {
    comprobar()
    observador = new MutationObserver(() => {
      clearTimeout(pendiente)
      pendiente = setTimeout(comprobar, 200)
    })
    observador.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden'],
    })
  }
})()
