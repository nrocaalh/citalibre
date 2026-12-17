// Módulo sin red compartido entre Node y el mundo aislado de la extensión.
;(() => {
  const sede = 'https://icp.administracionelectronica.gob.es/icpplus/index.html'
  const provincias =
    'A Coruña|Albacete|Alicante|Almería|Araba|Asturias|Ávila|Badajoz|Barcelona|Bizkaia|Burgos|Cáceres|Cádiz|Cantabria|Castellón|Ceuta|Ciudad Real|Córdoba|Cuenca|Gipuzkoa|Girona|Granada|Guadalajara|Huelva|Huesca|Illes Balears|Jaén|La Rioja|Las Palmas|León|Lleida|Lugo|Madrid|Málaga|Melilla|Murcia|Navarra|Ourense|Palencia|Pontevedra|Salamanca|S.Cruz Tenerife|Segovia|Sevilla|Soria|Tarragona|Teruel|Toledo|Valencia|Valladolid|Zamora|Zaragoza'.split(
      '|',
    )
  const tramites = {
    nie: ['Asignación de NIE', ['asignacion de nie', 'asignacion nie']],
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
  function enlace({ provincia: p, tramite: t }, hora = 0) {
    const data = perfil(p, t)
    if (!Number.isSafeInteger(hora) || hora < 0) throw Error('Hora inválida.')
    return (
      sede +
      '#cita-local=v1.' +
      provincias.indexOf(data.provincia) +
      '.' +
      data.tramite +
      '.' +
      hora
    )
  }
  function leer(url, now = Date.now()) {
    const u = new URL(url)
    const match = /^#cita-local=v1\.(\d{1,2})\.([a-z]+)\.(0|\d{13})$/.exec(u.hash)
    if (
      u.origin + u.pathname !== sede ||
      !match ||
      !provincias[+match[1]] ||
      !Object.hasOwn(tramites, match[2])
    )
      return null
    const h = Number(match[3])
    return {
      provincia: provincias[+match[1]],
      tramite: match[2],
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
  function resultado({ aviso = '', opciones = [] }) {
    const n = normal(aviso)
    if (
      /(no hay citas|no existen citas|no se dispone de citas|no quedan citas|no hay horas disponibles|no hay disponibilidad|no se han encontrado citas)/.test(
        n,
      )
    )
      return 'agotadas'
    if (
      /(sesion (ha )?(caducado|caducada|expirado)|acceso (bloqueado|denegado)|error|captcha)/.test(
        n,
      )
    )
      return 'revisar'
    const slot = opciones.some(
      (o) =>
        !o.disabled &&
        /\b(?:[0-2]?\d|3[01])[/.-](?:0?[1-9]|1[012])[/.-]\d{2,4}\b/.test(o.label) &&
        /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.test(o.label),
    )
    return slot ? 'opciones' : 'revisar'
  }
  globalThis.CitaLocal = Object.freeze({
    sede,
    provincias,
    tramites,
    normal,
    provincia,
    perfil,
    enlace,
    leer,
    elegir,
    resultado,
  })
})()
