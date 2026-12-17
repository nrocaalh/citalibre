import '../../pages/extension/catalogo.js'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

export const C = globalThis.CitaLocal
export const dias = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
const codigos = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const zona = 'Europe/Madrid'
const fmt = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zona,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
export const mostrar = (ts) => fmt.format(new Date(ts)) + ' (' + zona + ')'
const local = (ts) => Date.parse(fmt.format(new Date(ts)).replace(' ', 'T') + 'Z')
const compact = (ts) => new Date(ts).toISOString().replaceAll(/[-:]/g, '').slice(0, 15)
export function plan({ provincia, tramite, hora, dia = 'jueves', antes = 5 }, now = Date.now()) {
  const cfg = C.perfil(provincia, tramite)
  const d = dias.indexOf(C.normal(dia))
  if (d < 0) throw Error('Día no válido. Usa un día de la semana en castellano.')
  if (typeof hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora))
    throw Error('Indica la hora con el formato HH:MM de Madrid.')
  if (!Number.isInteger(antes) || antes < 0 || antes > 15)
    throw Error('Elige entre 0 y 15 minutos de antelación.')
  const [h, m] = hora.split(':').map(Number)
  const fecha = new Date(local(now))
  fecha.setUTCDate(fecha.getUTCDate() + ((d - fecha.getUTCDay() + 7) % 7))
  fecha.setUTCHours(h, m, 0, 0)
  // Madrid usa UTC+1 o UTC+2. No se desplaza una hora ambigua o inexistente.
  for (let week = 0; week < 2; week++) {
    const wall = fecha.getTime() + week * 7 * 86400000
    const candidates = [2, 1].map((off) => wall - off * 3600000).filter((ts) => local(ts) === wall)
    if (wall < local(now) && !candidates.some((ts) => ts > now)) continue
    if (candidates.length !== 1)
      throw Error('Esta hora coincide con el cambio de hora de Madrid. Escoge otra.')
    const objetivo = candidates[0]
    if (objetivo <= now) continue
    return {
      ...cfg,
      objetivo,
      abrir: Math.max(now, objetivo - antes * 60000),
      antes,
      dia: dias[d],
      hora,
    }
  }
  throw Error('No se pudo calcular la fecha.')
}
export function resumen(p) {
  return {
    provincia: p.provincia,
    tramite: C.tramites[p.tramite][0],
    apertura: mostrar(p.abrir),
    aviso: mostrar(p.objetivo),
    nota: 'Hora elegida por ti. Disponibilidad sin comprobar. La solicitud y la confirmación se hacen en la sede.',
  }
}
export function calendario(p, semanal = false, now = Date.now()) {
  const entry = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cita Local//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE',
    'TZID:Europe/Madrid',
    'BEGIN:DAYLIGHT',
    'DTSTART:19960331T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'TZNAME:CEST',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'DTSTART:19961027T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'TZNAME:CET',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    'UID:' + randomUUID() + '@cita.local',
    'DTSTAMP:' + compact(now) + 'Z',
    'DTSTART;TZID=Europe/Madrid:' + compact(local(p.objetivo)),
    'DURATION:PT15M',
  ]
  if (semanal) entry.push('RRULE:FREQ=WEEKLY;BYDAY=' + codigos[dias.indexOf(p.dia)])
  entry.push(
    'SUMMARY:Revisar cita de Extranjería en ' + p.provincia,
    'DESCRIPTION:Recordatorio personal. No es una reserva. Abre el enlace y comprueba la disponibilidad en la sede.',
    'URL:' + C.enlace(p),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Prepara la consulta de Extranjería',
    'TRIGGER:-PT' + p.antes + 'M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  )
  return (
    entry
      .map((s) => {
        let line = '',
          result = ''
        for (const c of s) {
          if (Buffer.byteLength(line + c) > 75) {
            result += line + '\r\n'
            line = ' '
          }
          line += c
        }
        return result + line
      })
      .join('\r\n') + '\r\n'
  )
}
export function abrirSede(cfg, hora = 0) {
  const u = C.enlace(cfg, hora)
  const [cmd, ...args] =
    process.platform === 'darwin'
      ? ['open', u]
      : process.platform === 'win32'
        ? ['rundll32.exe', 'url.dll,FileProtocolHandler', u]
        : ['xdg-open', u]
  return new Promise((ok, fail) => {
    const proc = spawn(cmd, args, { stdio: 'ignore', shell: false, windowsHide: true })
    const error = () => fail(Error('No se pudo abrir el navegador. Abre el enlace manualmente.'))
    proc.once('error', error)
    proc.once('close', (code) => (code === 0 ? ok(u) : error()))
  })
}
// El temporizador no envía peticiones. Solo abre el navegador una vez.
export async function esperar(
  p,
  { signal, now = Date.now, pausa = delay, abrir = abrirSede, emitir = () => {} } = {},
) {
  async function hasta(ts) {
    for (let restante = ts - now(); restante > 0; restante = ts - now()) {
      await pausa(Math.min(restante, 30000), undefined, { signal })
    }
    signal?.throwIfAborted()
  }
  await hasta(p.abrir)
  if (now() > p.objetivo + 60000) {
    emitir('vencido')
    return
  }
  try {
    await abrir(p, p.objetivo)
    emitir('abierto')
  } catch {
    emitir('manual')
  }
  await hasta(p.objetivo)
  emitir(now() > p.objetivo + 60000 ? 'vencido' : 'hora')
}
