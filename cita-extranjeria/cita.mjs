#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { createInterface } from 'node:readline/promises'
import { writeFile } from 'node:fs/promises'
import { C, plan, resumen, calendario, esperar, abrirSede } from './lib/plan.mjs'

const ayuda = `
Cita local  ·  Extranjería
node cita.mjs                  Menú interactivo
node cita.mjs lista            Provincias y trámites
node cita.mjs demo             Ejemplo sin conexión ni navegador
node cita.mjs enlace           Imprimir enlace para otro dispositivo
node cita.mjs abrir            Abrir la sede ahora en el navegador predeterminado
node cita.mjs plan             Revisar cuándo se abriría sin ejecutarlo
node cita.mjs esperar          Esperar y abrir una vez (mantén el equipo despierto)
node cita.mjs calendario       Guardar un recordatorio .ics para importar
node cita.mjs mcp              Servidor MCP local por stdio

Elige --provincia "Barcelona" --tramite huellas
Para plan, esperar y calendario, añade --hora HH:MM [--dia jueves] [--antes 5]
Para calendario puedes añadir --semanal y --archivo aviso.ics
Todos los horarios se interpretan en Europe/Madrid. El jueves es una preferencia.
Sin identificación, consulta de plazas ni reserva automática. La extensión opcional
preselecciona provincia y trámite si hay una única coincidencia.
`
const catalogo = Object.entries(C.tramites)
function lista() {
  console.log(catalogo.map(([k, [v]]) => k.padEnd(14) + v).join('\n'))
  console.log('\n' + C.provincias.join(' · '))
}
async function menu() {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  rl.on('SIGINT', () => {
    rl.close()
    process.exit(130)
  })
  async function pregunta(q, def = '') {
    return (await rl.question(q + (def ? ' [' + def + ']' : '') + ' › ')).trim() || def
  }
  async function elegir(q, choices) {
    console.log('\n' + q)
    choices.forEach(([key, label], i) => console.log('  ' + (i + 1) + '. ' + label))
    while (true) {
      const r = await pregunta('Número o código')
      const entry = choices.find(([id]) => id === r) || choices[Number(r) - 1]
      if (entry) return entry[0]
      console.log('Elige una de las opciones.')
    }
  }
  try {
    console.log('\nCITA LOCAL   /   Extranjería   ·   Sin datos personales')
    const tramite = await elegir(
      '¿Qué trámite necesitas?',
      catalogo.map(([id, [label]]) => [id, label]),
    )
    let provincia
    do {
      provincia = C.provincia(await pregunta('Provincia'))
      if (!provincia) console.log(C.provincias.join(' · '))
    } while (!provincia)
    const cmd = await elegir('¿Qué quieres hacer?', [
      ['abrir', 'Abrir la sede ahora'],
      ['esperar', 'Abrir antes de una hora elegida y avisar'],
      ['calendario', 'Crear recordatorio en el calendario'],
      ['enlace', 'Copiar el enlace desde la terminal'],
      ['plan', 'Ver la próxima fecha sin activar nada'],
    ])
    const opts = { provincia, tramite }
    if (['plan', 'esperar', 'calendario'].includes(cmd)) {
      console.log('Horario de Madrid elegido por ti. La sede no garantiza disponibilidad.')
      opts.dia = await pregunta('Día de la semana', 'jueves')
      opts.hora = await pregunta('Hora HH:MM')
      opts.antes = Number(await pregunta('Minutos de antelación (0–15)', '5'))
      if (cmd === 'calendario')
        opts.semanal = /^s(i|í)?$/i.test(await pregunta('¿Repetir cada semana? s/n', 'n'))
    }
    return { cmd, opts }
  } finally {
    rl.close()
  }
}
function detalles(p) {
  for (const [k, v] of Object.entries(resumen(p))) console.log(k.padEnd(12) + v)
}
async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      provincia: { type: 'string' },
      tramite: { type: 'string' },
      dia: { type: 'string' },
      hora: { type: 'string' },
      antes: { type: 'string' },
      archivo: { type: 'string' },
      semanal: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (positionals.length > 1) throw Error('Usa un único comando.')
  let cmd = positionals[0],
    opts = { ...values }
  if (opts.antes !== undefined) opts.antes = Number(opts.antes)
  if (values.help || cmd === 'ayuda' || (!cmd && !process.stdin.isTTY)) return console.log(ayuda)
  if (!cmd) ({ cmd, opts } = await menu())
  if (cmd === 'mcp') {
    const { servidor } = await import('./lib/mcp.mjs')
    return servidor()
  }
  if (cmd === 'lista') return lista()
  if (cmd === 'demo') {
    const p = plan({ provincia: 'Barcelona', tramite: 'nie', hora: '10:00' })
    console.log('SIMULACIÓN LOCAL · 10:00 es un ejemplo. No se abre ninguna página.')
    detalles(p)
    const op = C.elegir(
      [{ label: 'POLICIA-CERTIFICADOS Y ASIGNACION NIE' }, { label: 'POLICIA-ASIGNACIÓN DE NIE' }],
      p,
      'tramite',
    )
    console.log('Selección de prueba → ' + op.label)
    console.log('Sin cita → ' + C.resultado({ aviso: 'En este momento no hay citas disponibles' }))
    console.log('Horario ficticio → ' + C.resultado({ opciones: [{ label: '15/01/2030 11:15' }] }))
    console.log('No se ha programado ni reservado nada.')
    return
  }
  if (!['enlace', 'abrir', 'plan', 'esperar', 'calendario'].includes(cmd))
    throw Error('Comando desconocido. Usa --help.')
  if (cmd !== 'calendario' && (opts.semanal || opts.archivo))
    throw Error('--semanal y --archivo solo se usan con calendario.')
  const cfg = C.perfil(opts.provincia, opts.tramite)
  if (cmd === 'enlace' || cmd === 'abrir') {
    if (opts.hora || opts.dia || opts.antes !== undefined)
      throw Error('Para usar una hora selecciona «esperar» o «plan».')
    console.log(C.enlace(cfg))
    if (cmd === 'abrir') await abrirSede(cfg)
    return
  }
  const p = plan(opts)
  detalles(p)
  if (cmd === 'plan') return
  if (cmd === 'calendario') {
    const ruta = opts.archivo || 'cita-' + p.tramite + '-' + p.objetivo + '.ics'
    if (!ruta.endsWith('.ics')) throw Error('Elige un archivo .ics.')
    await writeFile(ruta, calendario(p, opts.semanal), { flag: 'wx', mode: 0o600 })
    console.log('Importa en tu calendario ' + ruta + (opts.semanal ? ' (semanal)' : ' (una vez)'))
    return
  }
  console.log('Mantén abierta esta terminal. Ctrl+C cancela la espera.')
  const mensajes = {
    abierto: 'Navegador abierto. Prepara la solicitud.',
    manual: 'Abre manualmente ' + C.enlace(p, p.objetivo),
    hora: 'Es la hora elegida. Solicita la cita en la sede.',
    vencido: 'La hora prevista ya ha pasado. Comprueba la sede manualmente.',
  }
  await esperar(p, { emitir: (k) => console.log('\x07' + mensajes[k]) })
}
main().catch((e) => {
  console.error(e.code === 'EEXIST' ? 'El archivo ya existe. Usa otro nombre.' : e.message)
  process.exitCode = 1
})
