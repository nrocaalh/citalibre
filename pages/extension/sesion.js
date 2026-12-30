// Cada pestaña conserva solamente su configuración pública en memoria durante 20 minutos.
importScripts('catalogo.js')
const clave = (id) => 'cita-' + id
chrome.tabs.onRemoved.addListener((id) => {
  chrome.storage.session.remove(clave(id))
})

function documentoPrincipal(emisor) {
  if (emisor.tab)
    return (
      Number.isInteger(emisor.tab.id) &&
      emisor.tab.id >= 0 &&
      emisor.frameId === 0 &&
      emisor.tab.incognito === false
    )
  // En Chrome un documento sin ventana solo aporta estos tres campos.
  const claves = Reflect.ownKeys(emisor)
  return claves.length === 3 && claves.every((clave) => ['id', 'origin', 'url'].includes(clave))
}

let consultando = false
function consultarPaso(reply) {
  const inicio = Date.now()
  const descubrir = inicio + 350
  const fin = inicio + 1500
  // Un canal por consulta permite reencontrar los documentos tras el reposo del worker.
  const consultaPaso = descubrir + ':' + crypto.randomUUID()
  const origen = new URL(CitaLocal.sede).origin
  let unico, espera
  consultando = true
  const limite = setTimeout(() => terminar('sin_respuesta'), 1500)
  function terminar(paso) {
    if (!reply) return
    const responder = reply
    reply = null
    clearTimeout(espera)
    clearTimeout(limite)
    chrome.runtime.onConnect.removeListener(recibir)
    unico?.disconnect()
    consultando = false
    responder(Date.now() < fin ? paso : 'sin_respuesta')
  }
  function recibir(puerto) {
    const emisor = puerto.sender
    if (
      !reply ||
      Date.now() >= descubrir ||
      puerto.name !== consultaPaso ||
      emisor?.id !== chrome.runtime.id ||
      emisor.origin !== origen ||
      !emisor.url?.startsWith(origen + '/') ||
      !documentoPrincipal(emisor) ||
      (emisor.documentLifecycle && emisor.documentLifecycle !== 'active')
    )
      return puerto.disconnect()
    if (unico) {
      puerto.disconnect()
      return terminar('varias')
    }
    unico = puerto
    puerto.onDisconnect.addListener(() => {
      void chrome.runtime.lastError
      terminar('sin_respuesta')
    })
  }
  function preguntar() {
    if (!unico) return terminar('sin_pestana')
    if (Date.now() >= fin) return terminar('sin_respuesta')
    unico.onMessage.addListener((paso) => {
      const pasos = ['provincia', 'tramite', 'oficina_tramite', 'oficina', 'manual', 'desconocida']
      terminar(pasos.includes(paso) ? paso : 'sin_respuesta')
    })
    try {
      unico.postMessage({ accion: 'paso', fin })
    } catch {
      terminar('sin_respuesta')
    }
  }
  chrome.runtime.onConnect.addListener(recibir)
  // La señal no contiene el paso. Así storage.session sigue reservada a la guía.
  chrome.storage.local
    .set({ consultaPaso })
    .then(() => chrome.storage.local.remove('consultaPaso'))
    .then(() => {
      if (reply) espera = setTimeout(preguntar, Math.max(0, descubrir - Date.now()))
    }, () => terminar('sin_respuesta'))
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.accion === 'consultarPaso') {
    if (
      Object.keys(msg).length !== 1 ||
      sender.id !== chrome.runtime.id ||
      sender.url !== chrome.runtime.getURL('paso.html') ||
      (sender.origin && sender.origin !== 'chrome-extension://' + chrome.runtime.id) ||
      (sender.documentLifecycle && sender.documentLifecycle !== 'active') ||
      (sender.frameId != null && sender.frameId !== 0) ||
      sender.tab?.incognito ||
      chrome.extension.inIncognitoContext !== false
    )
      return false
    if (consultando) {
      reply('sin_respuesta')
      return false
    }
    consultarPaso(reply)
    return true
  }
  if (
    sender.frameId !== 0 ||
    !sender.tab ||
    !sender.url ||
    new URL(sender.url).origin !== new URL(CitaLocal.sede).origin
  )
    return false
  const k = clave(sender.tab.id)
  async function responder() {
    if (msg === 'fin') {
      await chrome.storage.session.remove(k)
      return null
    }
    if (msg?.accion !== 'iniciar') return null
    const u = new URL(sender.url)
    if (u.pathname === '/icpplus/index.html') {
      u.hash = typeof msg.fragmento === 'string' ? msg.fragmento : ''
      const cfg = CitaLocal.leer(u)
      if (!cfg) {
        await chrome.storage.session.remove(k)
        return null
      }
      const actual = { ...cfg, fin: Date.now() + 20 * 60000 }
      await chrome.storage.session.set({ [k]: actual })
      return actual
    }
    const guardado = (await chrome.storage.session.get(k))[k]
    if (guardado && guardado.fin > Date.now()) return guardado
    await chrome.storage.session.remove(k)
    return null
  }
  responder().then(reply, () => reply(null))
  return true
})
