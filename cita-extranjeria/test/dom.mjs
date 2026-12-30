// Pruebas opcionales de integración con un DOM simulado. No abren la sede.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import { C } from '../lib/plan.mjs'
const { JSDOM } = createRequire(import.meta.url)('jsdom')
const src = (file) =>
  readFileSync(new URL('../../pages/extension/' + file, import.meta.url), 'utf8')
const id = 'a'.repeat(32)
const extension = 'chrome-extension://' + id
const panel = { id, origin: extension, url: extension + '/paso.html', frameId: 0 }
const consulta = { accion: 'consultarPaso' }
function evento() {
  const oyentes = new Set()
  return {
    addListener: (fn) => oyentes.add(fn),
    removeListener: (fn) => oyentes.delete(fn),
    emitir: (...args) => oyentes.forEach((fn) => fn(...args)),
  }
}
function entorno() {
  let recibir, quitar
  const memoria = new Map()
  const respuestas = []
  const onChanged = evento()
  const onConnect = evento()
  const chrome = {
    extension: { inIncognitoContext: false },
    runtime: {
      id,
      getURL: (file) => new URL(file, extension + '/').href,
      onConnect,
      onMessage: {
        addListener: (fn) => {
          recibir = fn
        },
      },
    },
    tabs: {
      onRemoved: {
        addListener: (fn) => {
          quitar = fn
        },
      },
    },
    storage: {
      onChanged,
      local: {
        set: async ({ consultaPaso }) =>
          onChanged.emitir({ consultaPaso: { newValue: consultaPaso } }, 'local'),
        remove: async () => onChanged.emitir({ consultaPaso: {} }, 'local'),
      },
      session: {
        get: async (k) => ({ [k]: memoria.get(k) }),
        remove: async (k) => memoria.delete(k),
        set: async (o) => Object.entries(o).forEach(([k, v]) => memoria.set(k, v)),
      },
    },
  }
  runInNewContext(src('sesion.js'), {
    importScripts: () => {},
    CitaLocal: C,
    chrome,
    URL,
    crypto,
    setTimeout,
    clearTimeout,
  })
  function enviar(msg, sender) {
    return new Promise((resolve) => {
      if (!recibir(msg, sender, resolve)) resolve(null)
    })
  }
  async function consultar(reloj) {
    const resultado = enviar(consulta, panel)
    await new Promise(setImmediate)
    reloj.tick(1500)
    return resultado
  }
  async function pagina(url, body, tab = 1, incognito = false) {
    const dom = new JSDOM('<!doctype html><html><body>' + body + '</body></html>', {
      url,
      runScripts: 'outside-only',
    })
    const w = dom.window
    let root,
      envios = 0
    const attach = w.Element.prototype.attachShadow
    w.Element.prototype.attachShadow = function (o) {
      root = attach.call(this, o)
      return root
    }
    w.Element.prototype.getClientRects = function () {
      return this.hidden ? [] : [{}]
    }
    w.document.addEventListener('submit', (e) => {
      envios++
      e.preventDefault()
    })
    w.document.addEventListener('click', () => envios++)
    w.document.addEventListener('change', () => envios++)
    const sender = {
      id,
      frameId: 0,
      tab: { id: tab, incognito },
      url: url.split('#')[0],
      origin: w.origin,
    }
    w.chrome = {
      extension: { inIncognitoContext: incognito },
      storage: { onChanged },
      runtime: {
        id,
        sendMessage: (msg) => enviar(msg, sender),
        connect({ name }) {
          const fondo = { name, sender, onMessage: evento(), onDisconnect: evento() }
          const pagina = { name, onMessage: evento(), onDisconnect: evento() }
          fondo.disconnect = pagina.onDisconnect.emitir
          pagina.disconnect = fondo.onDisconnect.emitir
          fondo.postMessage = pagina.onMessage.emitir
          pagina.postMessage = (msg) => {
            respuestas.push(msg)
            fondo.onMessage.emitir(msg)
          }
          queueMicrotask(() => onConnect.emitir(fondo))
          return pagina
        },
      },
    }
    w.eval(src('catalogo.js'))
    w.eval(src('paso.js'))
    await w.eval(src('asistente.js'))
    return {
      w,
      root,
      get envios() {
        return envios
      },
      doc: w.document,
      close: () => w.close(),
    }
  }
  return { pagina, memoria, quitar, respuestas, enviar, consultar }
}
const url = C.enlace({ provincia: 'Barcelona', tramite: 'nie' })
const bcn = new URL('/icpplustieb/', C.sede).href
const entrada =
  '<form><select id="form"><option>Selecciona Provincia</option><option>Barcelona</option><option>Zaragoza</option></select></form>'
const tramites =
  '<select id="tramiteGrupo[0]"><option>Despliega</option><option>Otro</option></select><select id="tramiteGrupo[1]"><option>Despliega</option><option>POLICIA-CERTIFICADOS Y ASIGNACION NIE</option><option>POLICIA-ASIGNACIÓN DE NIE</option></select>'
test('sin guía solo se devuelve el paso, sin leer valores, mover el foco ni actuar', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const oficina = '<select id="idSede"><option>Texto de la sede</option></select>'
  for (const [ruta, html, paso] of [
    [C.sede, entrada, 'provincia'],
    [C.sede + ';jsessionid=FICTICIO', entrada, 'provincia'],
    [new URL('/icpco/index.html', C.sede).href, entrada, 'provincia'],
    [bcn + 'citar?p=8', tramites, 'tramite'],
    [bcn + 'citar;jsessionid=FICTICIO?p=8', tramites, 'tramite'],
    [bcn + 'selectSede', tramites, 'tramite'],
    [bcn + 'acCitar', oficina, 'oficina'],
    [bcn + 'acCitar;jsessionid=FICTICIO', oficina, 'oficina'],
    [bcn + 'acEntrada;jsessionid=FICTICIO', entrada, 'manual'],
    [bcn + 'acCitar', oficina + '<input id="txtIdCitado" value="ficticio">', 'manual'],
    [C.sede, entrada + '<div class="g-recaptcha"></div>', 'manual'],
    [bcn + 'acCitar', '<label><input type="radio">31/05/2028 10:30</label>', 'manual'],
    [C.sede, '<fieldset disabled>' + entrada + '</fieldset>', 'desconocida'],
    [bcn + 'citar', '<main hidden>' + tramites + '</main>', 'desconocida'],
    [bcn + 'acCitar', tramites, 'desconocida'],
  ]) {
    const { pagina, consultar, respuestas, memoria } = entorno()
    const sitio = await pagina(ruta, html)
    try {
      assert.equal(sitio.root, undefined)
      const control = sitio.doc.querySelector('select,input')
      control.focus()
      const foco = sitio.doc.activeElement
      for (const campo of sitio.doc.querySelectorAll('select,input,option')) {
        Object.defineProperty(campo, 'value', { get: () => assert.fail('Lectura del valor') })
      }
      assert.deepEqual(respuestas, [])
      assert.equal(await consultar(t.mock.timers), paso, ruta + ' ' + html)
      assert.deepEqual(respuestas, [paso])
      assert.equal(sitio.doc.activeElement, foco)
      assert.equal(sitio.envios, 0)
      assert.equal(memoria.size, 0)
      assert.ok([...sitio.doc.querySelectorAll('select')].every((select) => select.selectedIndex === 0))
    } finally {
      sitio.close()
    }
  }
})

test('solo los avisos visibles con texto interrumpen la consulta del paso', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { pagina, consultar, respuestas } = entorno()
  const sitio = await pagina(
    C.sede,
    entrada + '<div class="error"><ul class="error_list"><li id="formError"> </li></ul></div>',
  )
  t.after(sitio.close)
  const error = sitio.doc.querySelector('#formError')
  assert.equal(await consultar(t.mock.timers), 'provincia')
  error.textContent = 'Debes seleccionar una provincia'
  error.style.display = 'none'
  assert.equal(await consultar(t.mock.timers), 'provincia')
  error.style.display = 'block'
  error.style.pointerEvents = 'none'
  assert.equal(await consultar(t.mock.timers), 'manual')
  error.parentElement.hidden = true
  assert.equal(await consultar(t.mock.timers), 'provincia')
  assert.deepEqual(respuestas, ['provincia', 'provincia', 'manual', 'provincia'])
})

test('el panel distingue la pantalla conjunta de oficina y trámite', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { pagina, consultar } = entorno()
  const sitio = await pagina(
    bcn + 'citar?p=8',
    '<select id="sede"><option>Cualquier oficina</option></select>' +
      tramites +
      '<div class="error"><ul><li style="display:none">Debes seleccionar un trámite</li></ul></div>',
  )
  t.after(sitio.close)
  assert.equal(await consultar(t.mock.timers), 'oficina_tramite')
  sitio.doc.querySelector('#sede').disabled = true
  assert.equal(await consultar(t.mock.timers), 'tramite')
  sitio.doc.querySelector('li').style.display = 'block'
  assert.equal(await consultar(t.mock.timers), 'manual')
  assert.equal(sitio.envios, 0)
})

test('solo el panel propio puede consultar y con varias pestañas no se pide el paso', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { pagina, enviar, consultar, respuestas } = entorno()
  for (const cambio of [{ url: C.sede }, { frameId: 1 }, { tab: { incognito: true } }]) {
    assert.equal(await enviar(consulta, { ...panel, ...cambio }), null)
  }
  const ajena = await pagina(C.sede.replace('.gob.es/', '.gob.es.ejemplo.org/'), entrada)
  t.after(ajena.close)
  const privada = await pagina(C.sede, entrada, 4, true)
  t.after(privada.close)
  const conectar = t.mock.method(privada.w.chrome.runtime, 'connect')
  assert.equal(await consultar(t.mock.timers), 'sin_pestana')
  assert.equal(conectar.mock.callCount(), 0)
  const primera = await pagina(C.sede, entrada, 2)
  t.after(primera.close)
  const segunda = await pagina(bcn + 'citar', tramites, 3)
  t.after(segunda.close)
  assert.equal(await consultar(t.mock.timers), 'varias')
  assert.deepEqual(respuestas, [])
})

test('una pestaña que recibe el aviso tarde no abre un canal', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { pagina, consultar } = entorno()
  const sitio = await pagina(C.sede, entrada)
  t.after(sitio.close)
  const conectar = t.mock.method(sitio.w.chrome.runtime, 'connect')
  const ahora = t.mock.method(sitio.w.Date, 'now', () => Date.now() + 650)
  const resultado = await consultar(t.mock.timers)
  assert.equal(conectar.mock.callCount(), 0)
  assert.equal(resultado, 'sin_pestana')
  ahora.mock.restore()
  assert.equal(await consultar(t.mock.timers), 'provincia')
  assert.equal(conectar.mock.callCount(), 1)
})

test('consultar no modifica las preferencias ni la caducidad de la guía activa', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { pagina, consultar, memoria } = entorno()
  const sitio = await pagina(url, entrada)
  t.after(sitio.close)
  assert.equal(memoria.size, 1)
  const antes = JSON.stringify([...memoria])
  assert.equal(await consultar(t.mock.timers), 'provincia')
  assert.equal(JSON.stringify([...memoria]), antes)
})

test('si la página no responde a tiempo, la siguiente consulta sigue funcionando', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { pagina, consultar } = entorno()
  const sitio = await pagina(C.sede, entrada)
  t.after(sitio.close)
  const runtime = sitio.w.chrome.runtime
  const conectar = runtime.connect
  runtime.connect = (opciones) => ({ ...conectar(opciones), postMessage() {} })
  assert.equal(await consultar(t.mock.timers), 'sin_respuesta')
  runtime.connect = conectar
  assert.equal(await consultar(t.mock.timers), 'provincia')
})

test('el panel solo consulta al pulsar y no muestra respuestas ajenas ni disponibilidad', async (t) => {
  const { window } = new JSDOM(src('paso.html'), { url: panel.url, runScripts: 'outside-only' })
  t.after(() => window.close())
  const mensajes = []
  let respuesta
  window.chrome = {
    extension: { inIncognitoContext: false, isAllowedIncognitoAccess: async () => false },
    runtime: {
      sendMessage: async (msg) => {
        mensajes.push({ ...msg })
        if (respuesta instanceof Error) throw respuesta
        return respuesta
      },
    },
  }
  window.eval(src('panel.js'))
  const boton = window.document.querySelector('#consultar')
  const estado = window.document.querySelector('#estado')
  assert.equal(boton.textContent.trim(), 'Consultar paso')
  assert.deepEqual(mensajes, [])
  for (const [valor, esperado] of [
    ['provincia', /provincia/i],
    ['tramite', /trámite/i],
    ['oficina_tramite', /oficina y trámite/i],
    ['oficina', /oficina/i],
    ['manual', /continúa/i],
    ['varias', /varias/i],
    ['sin_pestana', /no se ha detectado/i],
    ['sin_respuesta', /no hay respuesta/i],
    [new Error(), /no hay respuesta/i],
    ['Hay citas disponibles', /no se reconoce/i],
    ['constructor', /no se reconoce/i],
    [['oficina'], /no se reconoce/i],
  ]) {
    respuesta = valor
    boton.click()
    boton.click()
    await new Promise(setImmediate)
    assert.deepEqual(mensajes.splice(0), [consulta])
    assert.match(estado.textContent, esperado)
    assert.doesNotMatch(estado.textContent, /citas disponibles|horarios? visibles?/i)
  }
  window.chrome.extension.isAllowedIncognitoAccess = async () => true
  let incognito = false
  window.chrome.windows = { getCurrent: async () => ({ incognito }) }
  respuesta = 'provincia'
  boton.click()
  await new Promise(setImmediate)
  assert.deepEqual(mensajes.splice(0), [consulta])
  assert.match(estado.textContent, /provincia/i)
  incognito = true
  for (const privado of [false, true]) {
    window.chrome.extension.inIncognitoContext = privado
    boton.click()
    await new Promise(setImmediate)
    assert.deepEqual(mensajes, [])
    assert.match(estado.textContent, /incógnito/i)
  }
})

test('flujo provincial, trámite exacto y fin de sesión', async () => {
  const { pagina, memoria, quitar } = entorno()
  const a = await pagina(url, entrada)
  assert.equal(a.doc.querySelector('select').selectedIndex, 1)
  assert.ok(a.root.textContent.includes('Provincia preseleccionada'))
  assert.equal(a.envios, 0)
  a.close()
  const b = await pagina(bcn + 'citar?p=8&locale=es', tramites)
  assert.equal(b.doc.querySelectorAll('select')[1].selectedIndex, 2)
  assert.equal(b.envios, 0)
  b.close()
  const c = await pagina(bcn + 'acEntrada', '<input id="txtIdCitado" value="ficticio">')
  assert.equal(c.doc.querySelector('input').value, 'ficticio')
  assert.ok(!JSON.stringify([...memoria]).includes('ficticio'))
  c.close()
  quitar(1)
  assert.equal(memoria.size, 0)
})
test('un trámite ambiguo queda sin marcar y otra pestaña no hereda las preferencias', async () => {
  const { pagina } = entorno()
  ;(await pagina(url, entrada)).close()
  const a = await pagina(bcn + 'citar', tramites + tramites)
  assert.ok([...a.doc.querySelectorAll('select')].every((e) => e.selectedIndex === 0))
  assert.equal(a.envios, 0)
  a.close()
  const b = await pagina(bcn + 'citar', tramites, 2)
  assert.equal(b.root, undefined)
  b.close()
  const c = await pagina(C.sede, entrada)
  assert.equal(c.root, undefined)
  c.close()
})
test('opciones visibles, sin citas y error en la pantalla posterior', async () => {
  const { pagina } = entorno()
  ;(await pagina(url, entrada)).close()
  for (const [html, expected] of [
    ['<main><p>No hay citas disponibles</p></main>', 'no hay citas'],
    ['<div role="alert">Sesión caducada</div>', 'Comprueba el resultado'],
    ['<label><input type="radio">17/12/2026 10:10</label>', 'Hay 1 horario visible'],
    ['<label><input type="radio" disabled>17/12/2026 10:10</label>', 'Comprueba el resultado'],
  ]) {
    const x = await pagina(bcn + 'acCitar', html)
    try {
      assert.ok(x.root.querySelector('p').textContent.includes(expected))
      assert.equal(x.envios, 0)
      assert.equal(x.doc.querySelector(':checked'), null)
    } finally {
      x.close()
    }
  }
})
test('solo se actúa con el dominio y fragmento correctos', async () => {
  const { pagina } = entorno()
  for (const u of [
    url.replace('.gob.es/', '.gob.es.ejemplo.org/'),
    C.sede + '#cita-local=v1.8.noexiste.0',
  ]) {
    const x = await pagina(u, entrada)
    assert.equal(x.root, undefined)
    assert.equal(x.doc.querySelector('select').selectedIndex, 0)
    x.close()
  }
})

test('la extensión cuenta solo opciones visibles, únicas y habilitadas, sin copiar datos personales', async () => {
  const { pagina, memoria } = entorno()
  ;(await pagina(url, entrada)).close()
  const x = await pagina(
    bcn + 'acCitar',
    [
      '<form><input value="ignorar-documento-y-telefono"><table>',
      '<tr><td><input type="radio"></td><td>CITA 1</td><td>31/05/2028</td><td>10:15</td></tr>',
      '<tr><td><input type="radio"></td><td>CITA 2</td><td>31/05/2028</td><td>10:30</td></tr>',
      '<tr hidden><td><input type="radio"></td><td>31/05/2028 09:00</td></tr>',
      '<tr aria-disabled="true"><td><input type="radio"></td><td>31/05/2028 09:10</td></tr>',
      '</table>',
      '<select name="cita"><option>Selecciona</option><option>31/05/2028 10:30</option><option disabled>31/05/2028 11:15</option></select>',
      '<label><input type="radio" disabled>31/05/2028 10:45</label></form>',
    ].join(''),
  )
  try {
    assert.match(x.root.querySelector('p').textContent, /2 horarios visibles/)
    const copiar = x.root.querySelector('button')
    assert.equal(copiar.hidden, false)
    const copias = []
    Object.defineProperty(x.w.navigator, 'clipboard', {
      value: { writeText: async (text) => copias.push(text) },
    })
    copiar.click()
    assert.equal(copias.length, 1)
    assert.equal(copias[0], C.paraMuse(C.recuento(['31/05/2028 10:15', '31/05/2028 10:30'])))
    assert.equal(x.envios, 0)
    assert.equal(x.doc.querySelector(':checked:not(option)'), null)
    assert.doesNotMatch(JSON.stringify([...memoria]), /ignorar|2028|10:30/)
    const alerta = x.doc.createElement('p')
    alerta.setAttribute('role', 'alert')
    alerta.textContent = 'Sesión caducada'
    x.doc.body.append(alerta)
    await new Promise((resolve) => setTimeout(resolve, 240))
    assert.match(x.root.querySelector('p').textContent, /Comprueba el resultado/)
    assert.equal(copiar.hidden, true)
    copiar.click()
    assert.equal(copias.length, 1)
  } finally {
    x.close()
  }
})

test('no confundir mensajes genéricos, CAPTCHA, reservas existentes o estados contradictorios con disponibilidad', async () => {
  const { pagina } = entorno()
  ;(await pagina(url, entrada)).close()
  const sin = '<div role="alert">En este momento no hay citas disponibles.</div>'
  const hay = '<label><input type="radio">31/05/2028 10:30</label>'
  for (const [path, html] of [
    ['acEntrada', sin],
    ['acInfo', sin],
    ['acValidarEntrada', sin],
    ['acAnularCita', hay],
    ['acConfirmarCita', hay],
    ['acConsultarCitas', hay],
    ['acCitar', sin + hay],
    ['acCitar', sin + '<div role="alert">La sesión ha caducado</div>'],
    ['acCitar', sin + '<div id="captcha"></div>'],
    ['acCitar', hay + '<p class="mensaje">Cita ya confirmada</p>'],
    ['acCitar', '<main><p>Si no hay citas disponibles, consulte más tarde.</p></main>'],
    ['acCitar', '<label><input type="radio">31/02/2028 11:00</label>'],
    ['acCitar', hay + '<label><input type="radio">Horario pendiente</label>'],
  ]) {
    const x = await pagina(bcn + path, html)
    try {
      assert.doesNotMatch(
        x.root.querySelector('p').textContent,
        /\d+ horarios? visibles?/,
        path + ' ' + html,
      )
      assert.equal(x.root.querySelector('button').hidden, true)
      assert.equal(x.envios, 0)
    } finally {
      x.close()
    }
  }
})

test('la oficina y el trámite se reconocen aunque aparezcan tarde, sin activar eventos de ICP', async () => {
  const { pagina } = entorno()
  const enlace = C.enlace({ provincia: 'Barcelona', municipio: 'Manresa', tramite: 'nie' })
  ;(await pagina(enlace, entrada)).close()
  const x = await pagina(bcn + 'citar', '<main></main>')
  try {
    x.doc.querySelector('main').innerHTML = [
      '<select id="sede"><option>Otra oficina</option><option>Comisaría de Manresa, Soler i March</option></select>',
      '<select id="tramiteGrupo[0]" onchange="carga()"><option>Elige</option><option>POLICIA-ASIGNACIÓN DE N.I.E.</option></select>',
      '<div id="divSubTramites">Ver opciones</div>',
    ].join('')
    await new Promise((resolve) => setTimeout(resolve, 240))
    const t = x.root.querySelector('p').textContent
    assert.match(t, /Comisaría de Manresa/)
    assert.match(t, /N\.I\.E\./)
    assert.match(t, /opciones adicionales/)
    assert.ok([...x.doc.querySelectorAll('select')].every((e) => e.selectedIndex === 0))
    assert.equal(x.envios, 0)
  } finally {
    x.close()
  }
})
