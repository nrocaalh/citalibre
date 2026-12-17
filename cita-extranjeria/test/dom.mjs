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
function entorno() {
  let recibir, quitar
  const memoria = new Map()
  const chrome = {
    runtime: {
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
      session: {
        get: async (k) => ({ [k]: memoria.get(k) }),
        remove: async (k) => memoria.delete(k),
        set: async (o) => Object.entries(o).forEach(([k, v]) => memoria.set(k, v)),
      },
    },
  }
  runInNewContext(src('sesion.js'), { importScripts: () => {}, CitaLocal: C, chrome, URL })
  async function pagina(url, body, tab = 1) {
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
    w.chrome = {
      runtime: {
        sendMessage: (msg) =>
          new Promise((resolve) => {
            if (!recibir(msg, { frameId: 0, tab: { id: tab }, url: url.split('#')[0] }, resolve))
              resolve(null)
          }),
      },
    }
    w.eval(src('catalogo.js'))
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
  return { pagina, memoria, quitar }
}
const url = C.enlace({ provincia: 'Barcelona', tramite: 'nie' })
const bcn = new URL('/icpplustieb/', C.sede).href
const entrada =
  '<form><select id="form"><option>Selecciona Provincia</option><option>Barcelona</option><option>Zaragoza</option></select></form>'
const tramites =
  '<select id="tramiteGrupo[0]"><option>Despliega</option><option>Otro</option></select><select id="tramiteGrupo[1]"><option>Despliega</option><option>POLICIA-CERTIFICADOS Y ASIGNACION NIE</option><option>POLICIA-ASIGNACIÓN DE NIE</option></select>'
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
