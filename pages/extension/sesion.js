// Cada pestaña conserva solamente su configuración pública en memoria durante 20 minutos.
importScripts('catalogo.js')
const clave = (id) => 'cita-' + id
chrome.tabs.onRemoved.addListener((id) => {
  chrome.storage.session.remove(clave(id))
})
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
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
