import './extension/catalogo.js'

export const C = globalThis.CitaLocal
export const toda = 'Toda la provincia de Barcelona'
export const lugares = [...C.municipios, toda]
export const tramites = Object.keys(C.tramites)
export const procedimiento =
  'https://mptmd.sede.gob.es/pagina?id=Extranjeria-cita-previa-extranjeria'
export const ayuda = 'https://mptmd.sede.gob.es/pagina?id=ayuda_cita_previa'
export const nie = {
  requisitos:
    'https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_asignacion_nie.php',
  formulario_ex15:
    'https://www.inclusion.gob.es/documents/d/migraciones/ex15-formulario-nie-y-certificados',
  tasa_790_012: 'https://sede.policia.gob.es/Tasa790_012/',
}

const manresa = {
  nombre: 'Comisaría de Manresa',
  direccion: 'C/ Soler i March, 5, 08240 Manresa',
  telefono: '938749910',
  directorio:
    'https://sede.policia.gob.es/portalCiudadano/_es/dependencias_localizador_accesible_servicios.php?tipod=4',
  nota: 'Referencia del directorio de la Policía. Comprueba qué oficina te ofrece la sede y revisa la dirección del justificante.',
}

export const pantallas = {
  provincia: 'Elegir provincia',
  tramite: 'Elegir trámite',
  acceso: 'Revisar requisitos y entrar',
  identificacion: 'Identificarse',
  solicitud: 'Solicitar cita',
  oficina: 'Escoger oficina',
  horarios: 'Ver los horarios',
  confirmar: 'Confirmar la cita',
  justificante: 'Guardar el justificante',
  incidencia: 'Resolver un problema de acceso',
}

function soloCampos(p, campos) {
  return (
    p &&
    typeof p === 'object' &&
    !Array.isArray(p) &&
    Object.keys(p).every((k) => campos.includes(k))
  )
}

// Los municipios son preferencias para el usuario. La lista de oficinas la decide ICP.
export function preparar(p) {
  if (!soloCampos(p, ['provincia', 'tramite', 'municipio', 'pantalla'])) return null
  const { provincia = 'Barcelona', tramite, municipio = toda, pantalla = 'provincia' } = p
  if (
    provincia !== 'Barcelona' ||
    !tramites.includes(tramite) ||
    !lugares.includes(municipio) ||
    typeof pantalla !== 'string' ||
    !Object.hasOwn(pantallas, pantalla)
  )
    return null

  const nombre = C.tramites[tramite][0]
  const zona = municipio === toda ? {} : { municipio }
  const pasos = {
    provincia: 'Abre la sede, selecciona Barcelona como provincia y pulsa «Aceptar».',
    tramite:
      tramite === 'otro'
        ? 'Elige el trámite en la lista de la sede y revisa sus requisitos.'
        : 'Busca «' + nombre + '» en la sede. Revisa si hay varias modalidades antes de aceptar.',
    acceso: 'Lee los requisitos y elige una de las formas de acceso que te ofrezca la sede.',
    identificacion:
      'Introduce los datos que te pidan solo en la sede. No envíes documentos, claves ni códigos al chat.',
    solicitud: 'Pulsa «Solicitar cita» en la sede para ver las opciones de tu solicitud.',
    oficina: zona.municipio
      ? 'Si aparece ' +
        municipio +
        ', elige allí la oficina que te interese. Comprueba el nombre y la dirección.'
      : 'Elige una oficina de la lista de la sede y comprueba su dirección.',
    horarios:
      'Si quieres que Muse cuente los horarios, pídeselo cuando pueda ver la pantalla de resultados. Si usas otro navegador, puedes compartir solo las fechas y horas.',
    confirmar:
      'Elige una hora en la sede, comprueba los datos y completa la confirmación que te pida.',
    justificante:
      'Busca la confirmación de la sede y guarda el justificante. Si tienes dudas, consulta las citas confirmadas antes de pedir otra.',
    incidencia:
      'Un error de acceso no indica que se hayan agotado las citas. Sigue el aviso de la sede. Si continúa, consulta la ayuda oficial o llama al 060.',
  }
  return {
    provincia,
    municipio,
    tramite,
    nombre_tramite: nombre,
    sede_oficial: C.sede,
    enlace_solicitud: C.enlace({ provincia, tramite, ...zona }),
    procedimiento,
    ayuda,
    ...(tramite === 'nie' ? { documentacion_nie: nie } : {}),
    ...(municipio === 'Manresa' && tramite === 'nie' ? { oficina_referencia: manresa } : {}),
    pantalla,
    siguiente_paso: pasos[pantalla],
    guia_muse: {
      dominio: new URL(C.sede).hostname,
      accion:
        pantalla === 'provincia'
          ? 'abrir_o_compartir_enlace'
          : pantalla === 'horarios'
            ? 'contar_con_permiso'
            : 'guiar_sin_reiniciar',
      ceder_control: [
        'acceso',
        'identificacion',
        'solicitud',
        'oficina',
        'confirmar',
        'justificante',
        'incidencia',
      ].includes(pantalla),
      instrucciones:
        pantalla === 'provincia'
          ? 'Ofrece abrir enlace_solicitud en el navegador de Muse si está disponible o entrega el enlace para abrirlo en el navegador personal. Avisa de que Muse puede ver la página compartida. Deja que la persona tome el control antes de identificarse.'
          : pantalla === 'horarios'
            ? 'Si te lo pide y ves la pantalla oficial, llama a contar_citas_visibles con lectura navegador_muse y solo sus fechas y horas seleccionables. Si la persona te las indica, usa lectura usuario. La sede puede mostrar solo las primeras opciones. Cede el control para elegir y confirmar.'
            : 'Mantén la sesión actual. Explica solo el siguiente paso. Para datos personales, verificaciones y confirmación, indica a la persona que tome el control del navegador. Si aparece un bloqueo, sigue las indicaciones oficiales.',
    },
    pasos: Object.entries(pasos)
      .filter(([id]) => id !== 'incidencia')
      .map(([, paso]) => paso),
    ...C.recuento(),
    reserva_confirmada: false,
    mensaje:
      'La disponibilidad se ve en tu sesión de la sede. CitaLibre no ha consultado esa sesión ni enviado una solicitud.',
  }
}

export const patron =
  '^(?:0[1-9]|[12][0-9]|3[01])/(?:0[1-9]|1[0-2])/20[0-9]{2} (?:[01][0-9]|2[0-3]):[0-5][0-9]$'
export const mensajeSinCitas = 'No hay citas disponibles'
const formato = new RegExp(patron)
export function contar(p) {
  if (!soloCampos(p, ['horarios', 'mensaje_sede', 'lectura'])) return null
  const { horarios = [], mensaje_sede, lectura = 'usuario' } = p
  if (
    !['usuario', 'navegador_muse'].includes(lectura) ||
    !Array.isArray(horarios) ||
    horarios.length > 100 ||
    horarios.some(
      (h) => typeof h !== 'string' || h.length !== 16 || !formato.test(h) || C.horario(h) !== h,
    ) ||
    (mensaje_sede !== undefined && mensaje_sede !== mensajeSinCitas)
  )
    return null
  const datos = C.recuento(horarios, mensaje_sede === mensajeSinCitas)
  const n = datos.citas_visibles
  const compartida = lectura === 'navegador_muse'
  const contexto = compartida ? 'En la pantalla compartida' : 'En los datos que compartes'
  const cantidad = n === 1 ? 'un horario distinto' : n + ' horarios distintos'
  const mensaje =
    n === null
      ? 'No se puede determinar la disponibilidad con estos datos. Revisa la pantalla de la sede.'
      : n === 0
        ? 'Según el mensaje de la pantalla, no se ofrecen citas en esa consulta.'
        : contexto + ' hay ' + cantidad + '. Comprueba la disponibilidad y confirma en la sede.'
  return {
    ...datos,
    accion_muse: n === null ? 'revisar_pantalla' : n === 0 ? 'seguir_buscando' : 'avisar_ya',
    origen: compartida ? 'pantalla_compartida_con_muse' : 'datos_aportados_por_el_usuario',
    verificado_por_servidor: false,
    reserva_confirmada: false,
    mensaje,
    alcance:
      'La sede puede mostrar solo el primer horario o los tres primeros. Se desconoce el total de plazas de la oficina.',
  }
}

export const modos = ['avisar', 'reservar']
export const frecuencia = { minimo: 10, maximo: 120, defecto: 15 }

// Plan para que Muse busque citas por su cuenta con una tarea programada y su
// navegador. Los datos personales los guarda Muse y solo los escribe en la sede:
// CitaLibre nunca los recibe.
export function vigilar(p) {
  if (!soloCampos(p, ['provincia', 'tramite', 'municipio', 'cada_minutos', 'modo'])) return null
  const { cada_minutos = frecuencia.defecto, modo = 'avisar', ...resto } = p
  if (
    !Number.isInteger(cada_minutos) ||
    cada_minutos < frecuencia.minimo ||
    cada_minutos > frecuencia.maximo ||
    !modos.includes(modo)
  )
    return null
  const guia = preparar(resto)
  if (!guia) return null
  const reservar = modo === 'reservar'
  const lugar = guia.municipio === toda ? 'cualquier oficina de la provincia' : guia.municipio
  return {
    ...C.recuento(),
    reserva_confirmada: false,
    provincia: guia.provincia,
    municipio: guia.municipio,
    tramite: guia.tramite,
    nombre_tramite: guia.nombre_tramite,
    modo,
    cada_minutos,
    enlace_solicitud: guia.enlace_solicitud,
    sede_oficial: guia.sede_oficial,
    ...(guia.oficina_referencia ? { oficina_referencia: guia.oficina_referencia } : {}),
    datos_para_la_sede: [
      'Tipo de documento y número (pasaporte o NIE)',
      'Nombre y apellidos tal como figuran en el documento',
      'Año de nacimiento',
      'País de nacionalidad',
      'Teléfono móvil y correo electrónico para la confirmación',
    ],
    antes_de_empezar: [
      'Explica en una frase que vas a revisar la sede oficial cada ' +
        cada_minutos +
        ' minutos desde tu navegador y que avisarás en este chat cuando aparezcan horarios.',
      'Pide los datos de datos_para_la_sede que la sede solicite. Guárdalos solo para rellenar el formulario de ' +
        new URL(guia.sede_oficial).hostname +
        '. No los envíes a CitaLibre ni a ningún otro servicio.',
      reservar
        ? 'Confirma que la persona te autoriza a elegir el primer horario de ' +
          lugar +
          ' y a completar la reserva. Avísale de que tendrá que pasarte el código que envíe la sede.'
        : 'Confirma que solo quiere un aviso y que reservará ella misma.',
      'Crea una tarea programada en Muse que repita «cada_comprobacion» cada ' +
        cada_minutos +
        ' minutos hasta que se cumpla una condición de «detener_cuando».',
    ],
    cada_comprobacion: [
      'Abre enlace_solicitud en tu navegador. Elige Barcelona, el trámite «' +
        guia.nombre_tramite +
        '» y entra sin Cl@ve con los datos de la persona.',
      'Pulsa «Solicitar cita». Si la sede ofrece oficinas, elige ' +
        lugar +
        (guia.municipio === toda ? '.' : ' si aparece; si no aparece, cuenta como sin citas allí.'),
      'Lee solo los horarios seleccionables y llama a contar_citas_visibles con lectura navegador_muse. Si la sede dice que no hay citas, envía mensaje_sede.',
      'Sigue la accion_muse que devuelva contar_citas_visibles. Si no hay citas, sal de la sesión sin reservar y espera a la siguiente comprobación sin avisar.',
    ],
    al_encontrar: reservar
      ? [
          'Avisa enseguida en el chat (y por la vía de notificación que use la persona) con la oficina, la fecha y la hora.',
          'Elige el primer horario de ' + lugar + ' y avanza hasta la confirmación.',
          'Si la sede envía un código por SMS o correo, pídeselo a la persona y escríbelo solo en la sede. Si no responde antes de que caduque la sesión, avisa y sigue buscando.',
          'Cuando la sede confirme, comparte el número de justificante y detén la búsqueda. Nunca digas que hay reserva sin la confirmación de la sede.',
        ]
      : [
          'Avisa enseguida en el chat (y por la vía de notificación que use la persona) con la oficina, el número de horarios y el primero, más enlace_solicitud.',
          'No reserves. Si la persona te lo pide, entra de nuevo y continúa como en el modo reservar.',
          'No repitas el aviso para los mismos horarios en la siguiente comprobación.',
        ],
    detener_cuando: [
      'La sede confirma una cita para esta persona.',
      'La persona pide parar o ya tiene cita.',
      'Llevas 7 días sin encontrar citas: pregunta si quiere continuar.',
    ],
    ritmo: [
      'No compruebes con más frecuencia de cada ' +
        frecuencia.minimo +
        ' minutos ni abras varias sesiones a la vez.',
      'Si aparece un captcha o una verificación, pide a la persona que la resuelva. No intentes saltarla.',
      'Si la sede bloquea el acceso o da un error, espera al menos 30 minutos antes de volver a intentarlo. Un error no significa que no haya citas.',
    ],
    mensaje:
      'Plan de búsqueda preparado. La búsqueda la hace Muse con su navegador en la sede oficial. CitaLibre no recibe datos personales ni reserva por su cuenta.',
  }
}
