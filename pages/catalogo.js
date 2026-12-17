// Nombres de la sede y correspondencias exactas con las fichas públicas.
export const tramites = {
  nie: {
    nombre: 'Asignación de NIE',
    codigo: '4031',
    etiquetas: ['Asignación de NIE'],
  },
  huellas: {
    nombre: 'Toma de huellas para la TIE',
    codigo: '4010',
    etiquetas: ['Toma de huellas (TIE)'],
  },
  recogida: {
    nombre: 'Recogida de la TIE',
    codigo: '4036',
    etiquetas: ['Recogida de TIE'],
  },
  ue: {
    nombre: 'Certificado de registro de ciudadano de la UE',
    codigo: '4038',
    etiquetas: ['Certificado de registro de ciudadano de la UE'],
  },
  regreso: {
    nombre: 'Autorización de regreso',
    codigo: '20',
    etiquetas: ['Autorización de regreso'],
  },
}

export const oficinas = [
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

export const provincia = 'Toda la provincia de Barcelona'
export const sede = 'https://icp.administracionelectronica.gob.es/icpplus/index.html'

export function slug(s) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’` ]/g, '-')
}

export function elegir(p) {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    Object.keys(p).some((k) => !['provincia', 'municipio', 'tramite', 'ultimo_aviso'].includes(k))
  )
    return null
  const { provincia: region = 'Barcelona', municipio = provincia, tramite = 'nie' } = p
  if (
    region !== 'Barcelona' ||
    typeof tramite !== 'string' ||
    !Object.hasOwn(tramites, tramite) ||
    typeof municipio !== 'string' ||
    municipio.length > 48
  )
    return null
  const lugar = [...oficinas, provincia].find((n) => slug(n) === slug(municipio.trim()))
  if (!lugar) return null
  const seleccion = { provincia: 'Barcelona', municipio: lugar, tramite }
  if (Object.hasOwn(p, 'ultimo_aviso')) {
    const id = p.ultimo_aviso
    const prefijo = slug(lugar) + '-' + tramite + '-'
    if (
      typeof id !== 'string' ||
      !id.startsWith(prefijo) ||
      !/^\d{13}$/.test(id.slice(prefijo.length))
    )
      return null
    seleccion.ultimo_aviso = id
  }
  return seleccion
}
