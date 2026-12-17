// Módulo sin red compartido entre Node y el mundo aislado de la extensión.
;(() => {
  const sede = 'https://icp.administracionelectronica.gob.es/icpplus/index.html'
  const provincias =
    'A Coruña|Albacete|Alicante|Almería|Araba|Asturias|Ávila|Badajoz|Barcelona|Bizkaia|Burgos|Cáceres|Cádiz|Cantabria|Castellón|Ceuta|Ciudad Real|Córdoba|Cuenca|Gipuzkoa|Girona|Granada|Guadalajara|Huelva|Huesca|Illes Balears|Jaén|La Rioja|Las Palmas|León|Lleida|Lugo|Madrid|Málaga|Melilla|Murcia|Navarra|Ourense|Palencia|Pontevedra|Salamanca|S.Cruz Tenerife|Segovia|Sevilla|Soria|Tarragona|Teruel|Toledo|Valencia|Valladolid|Zamora|Zaragoza'.split(
      '|',
    )
  // Estos índices forman parte de los enlaces. Añadir municipios siempre al final.
  const municipios = [
    'Manresa',
    'Badalona',
    'Barcelona',
    'Castelldefels',
    'Cerdanyola del Vallès',
    'Cornellà de Llobregat',
    'El Prat de Llobregat',
    'Granollers',
    'Igualada',
    "L'Hospitalet de Llobregat",
    'Mataró',
    'Ripollet',
    'Rubí',
    'Sabadell',
    'Sant Adrià del Besòs',
    'Sant Boi de Llobregat',
    'Sant Feliu de Llobregat',
    'Santa Coloma de Gramenet',
    'Terrassa',
    'Vic',
    'Viladecans',
    'Vilanova i la Geltrú',
  ]

  const tramites = {
    nie: [
      'Asignación de NIE',
      ['asignacion de nie', 'asignacion nie', 'asignacion de n i e', 'asignacion n i e'],
    ],
    huellas: [
      'Toma de huellas para la TIE',
      [
        'toma de huellas expedicion de tarjeta inicial renovacion duplicado y ley 14 2013',
        'toma de huellas expedicion de tarjeta',
      ],
    ],
    recogida: [
      'Recogida de la TIE',
      [
        'recogida de tarjeta de identidad de extranjero tie',
        'recogida de tarjeta de identidad de extranjero',
        'recogida de tie',
        'recogida de la tie',
      ],
    ],
    ue: [
      'Certificado de registro de ciudadano de la UE',
      [
        'certificado de registro de ciudadano de la u e',
        'certificado de registro de ciudadano de la ue',
        'certificado de registro de ciudadano de la union europea',
      ],
    ],
    regreso: ['Autorización de regreso', ['autorizacion de regreso']],
    invitacion: ['Carta de invitación', ['carta de invitacion']],
    concordancia: [
      'Certificado de concordancia',
      ['certificados concordancia', 'certificado de concordancia', 'certificados de concordancia'],
    ],
    otro: ['Elegir otro trámite en la sede', []],
  }
  const normal = (value) =>
    String(value)
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  function provincia(value) {
    const s = normal(value)
    const aliases = {
      alava: 'Araba',
      vizcaya: 'Bizkaia',
      guipuzcoa: 'Gipuzkoa',
      gerona: 'Girona',
      lerida: 'Lleida',
      orense: 'Ourense',
      'islas baleares': 'Illes Balears',
      'santa cruz de tenerife': 'S.Cruz Tenerife',
    }
    return (
      provincias.find((p) => normal(p) === s) || (Object.hasOwn(aliases, s) ? aliases[s] : null)
    )
  }
  function perfil(p, t) {
    const name = provincia(p)
    if (!name || typeof t !== 'string' || !Object.hasOwn(tramites, t))
      throw Error('Revisa la provincia y el código de trámite con «lista».')
    return { provincia: name, tramite: t }
  }
  function enlace({ provincia: p, tramite: t, municipio }, hora = 0) {
    const data = perfil(p, t)
    if (!Number.isSafeInteger(hora) || hora < 0) throw Error('Hora inválida.')
    if (
      municipio !== undefined &&
      (data.provincia !== 'Barcelona' || !municipios.includes(municipio))
    ) {
      throw Error('Municipio inválido.')
    }
    return (
      sede +
      '#cita-local=v1.' +
      provincias.indexOf(data.provincia) +
      '.' +
      data.tramite +
      '.' +
      hora +
      (municipio ? '.' + municipios.indexOf(municipio) : '')
    )
  }
  function leer(url, now = Date.now()) {
    const u = new URL(url)
    const match = /^#cita-local=v1\.(\d{1,2})\.([a-z]+)\.(0|\d{13})(?:\.(\d{1,2}))?$/.exec(u.hash)
    if (
      u.origin + u.pathname !== sede ||
      !match ||
      !provincias[+match[1]] ||
      (match[4] !== undefined &&
        (provincias[+match[1]] !== 'Barcelona' || !municipios[+match[4]])) ||
      !Object.hasOwn(tramites, match[2])
    )
      return null
    const h = Number(match[3])
    return {
      provincia: provincias[+match[1]],
      tramite: match[2],
      ...(match[4] === undefined ? {} : { municipio: municipios[+match[4]] }),
      hora: h >= now && h - now <= 15 * 60000 ? h : 0,
    }
  }
  // No se elige con coincidencia parcial. Hay varios trámites distintos con "NIE".
  function elegir(items, cfg, tipo) {
    const matches = items.filter((o) => {
      if (o.disabled || !o.label) return false
      if (tipo === 'provincia') return normal(o.label) === normal(cfg.provincia)
      const n = normal(o.label).replace(/^policia (nacional )?/, '')
      return tramites[cfg.tramite][1].includes(n)
    })
    return matches.length === 1 ? matches[0] : null
  }
  // Una fecha y una hora seleccionables son una opción, aunque aparezcan en dos controles.
  // No se infiere el número de plazas que hay detrás de cada hora.
  const patronHorario = String.raw`\b(\d{1,2})([/.-])(\d{1,2})\2(20\d{2})\s*(?:[,·–|-]\s*)?(?:(?:a las|hora)\s*:?\s*)?(\d{1,2}):(\d{2})\b`
  const dos = (n) => String(n).padStart(2, '0')
  function horario(texto) {
    if (typeof texto !== 'string' || texto.length > 500) return null
    const encontrados = [...texto.matchAll(new RegExp(patronHorario, 'gi'))]
    if (encontrados.length !== 1 || (texto.match(/\d{1,2}:\d{2}/g) || []).length !== 1) return null
    const [, dia, , mes, ano, hora, minuto] = encontrados[0]
    const fecha = new Date(Date.UTC(+ano, mes - 1, +dia))
    if (fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== +dia || hora > 23 || minuto > 59)
      return null
    return dos(dia) + '/' + dos(mes) + '/' + ano + ' ' + dos(hora) + ':' + minuto
  }

  const sinCitas =
    /^(?:(?:en este momento|en estos momentos|actualmente|ahora mismo) )?(?:(?:no hay|no existen|no quedan|no se dispone de|no se han encontrado) citas(?: disponibles| libres)?|no hay horas disponibles|no hay disponibilidad de citas)(?: para (?:este|el) tramite(?: seleccionado)?| en (?:esta|la) oficina(?: seleccionada)?)?$/
  const problema =
    /\b(?:sesion (?:ha )?(?:caducado|caducada|expirado|expirada|finalizado|cerrada)|acceso (?:bloqueado|denegado)|error|captcha|intente(?:lo)? de nuevo|no se ha podido|no disponible temporalmente|solicitud rechazada|cita (?:ya )?(?:reservada|confirmada|concertada|asignada)|justificante de cita)\b/
  function negativa(texto) {
    const s = texto.trim()
    return !problema.test(normal(s)) && sinCitas.test(normal(s.split(/[.!?\n]/, 1)[0]))
  }
  function recuento(horarios = [], agotadas = false) {
    const unicos = [...new Set(horarios)]
    const n = unicos.length
    if (unicos.includes(null) || (n > 0 && agotadas) || (!n && !agotadas)) {
      return { estado: 'sin_comprobar', citas_visibles: null, total_citas: null, horarios: [] }
    }
    return {
      estado: n ? 'horarios_visibles' : 'sin_citas_visibles',
      citas_visibles: n,
      total_citas: null,
      horarios: unicos,
    }
  }
  function analizar({ avisos = [], opciones = [] }) {
    const habilitadas = opciones.filter((o) => !o.disabled)
    if (
      avisos.some((m) => problema.test(normal(m))) ||
      habilitadas.some((o) =>
        /\b(?:ocupada|agotada|reservada|no disponible|cancelada)\b/.test(normal(o.label)),
      )
    )
      return recuento()
    return recuento(
      habilitadas.map((o) => horario(o.label)),
      avisos.some(negativa),
    )
  }

  // El pegado tiene una gramática más estricta que un control de la sede.
  // Se descarta el bloque completo si contiene texto desconocido o datos identificativos.
  function pegar(texto) {
    if (typeof texto !== 'string' || texto.length > 12000 || !texto.trim()) return recuento()
    const limpio = texto.trim().replace(/\r/g, '')
    if (sinCitas.test(normal(limpio)) && !/\d/.test(limpio)) return recuento([], true)
    const filas = limpio
      .replace(/^(?:cita\s+)?fecha\s+(?:y\s+)?hora\s*\n/i, '')
      .replace(/(?:^|\s)cita\s*(?:n[º°.]?\s*)?\d{1,3}\s*[-:.)]?\s+(?=\d{1,2}[/.-])/gi, ' ')
      .trim()
      .split(/\s+(?=\d{1,2}[/.-])/)
    if (filas.length > 100) return recuento()
    const fila = new RegExp('^' + patronHorario + '$', 'i')
    return recuento(filas.map((s) => (fila.test(s) ? horario(s) : null)))
  }
  function paraMuse(datos) {
    if (datos.citas_visibles === null) return ''
    if (!datos.citas_visibles)
      return 'La sede indica «No hay citas disponibles» en mi consulta. ¿Qué puedo hacer ahora?'
    return (
      'Estos son los horarios que veo en la sede. Usa CitaLibre para contarlos y dime cómo confirmar uno allí.\n' +
      datos.horarios.join('\n')
    )
  }
  function resultado({ aviso = '', opciones = [] }) {
    const { citas_visibles: n } = analizar({ avisos: [aviso], opciones })
    return n === null ? 'revisar' : n === 0 ? 'agotadas' : 'opciones'
  }
  globalThis.CitaLocal = Object.freeze({
    sede,
    provincias,
    municipios,
    tramites,
    normal,
    provincia,
    perfil,
    enlace,
    leer,
    elegir,
    horario,
    recuento,
    analizar,
    pegar,
    paraMuse,
    resultado,
  })
})()
