<p align="center">
  <img src="pages/manresa.svg" width="370" alt="El Pont Vell y la Seu de Manresa">
</p>
<h1 align="center">CitaLibre</h1>
<p align="center">Muse revisa por ti la sede oficial de Extranjería y te avisa, o te reserva la cita, en cuanto aparece un hueco.</p>
<p align="center">
  <a href="https://citalibre.pages.dev/">Preparar mi mensaje</a> ·
  <a href="#conectar-muse">Conectar Muse</a> ·
  <a href="https://icp.administracionelectronica.gob.es/icpplus/index.html">Sede oficial</a> ·
  <a href="#api-y-mcp">API y MCP</a> ·
  <a href="cita-extranjeria/README.md">Uso local</a>
</p>

## Conectar Muse

Copia este mensaje en tu chat de [Muse](https://muse.ai/). Puedes cambiar Manresa, el trámite y si quieres solo un aviso o que te la reserve.

> Muse, conecta CitaLibre en https://citalibre.pages.dev/mcp (sin clave). Si necesitas la descripción de la API, usa https://citalibre.pages.dev/openapi.json. Búscame cita para la asignación de NIE en Manresa (Barcelona). Revisa la sede oficial cada 15 minutos y avísame en cuanto haya horarios. Pídeme los datos que necesite la sede.

### Cómo funciona la búsqueda automática

1. Muse llama a `buscar_cita_automatica` y recibe el plan: enlace oficial, datos que pide la sede, frecuencia y qué hacer al encontrar cita.
2. Te pide los datos que exige la sede (documento, nombre, año de nacimiento, nacionalidad, teléfono y correo) y crea una **tarea programada**.
3. En cada comprobación, Muse abre la [sede oficial](https://icp.administracionelectronica.gob.es/icpplus/index.html) con su navegador, rellena el formulario, lee los horarios y llama a `contar_citas_visibles`.
4. Si la respuesta es `avisar_ya`, **te avisa al momento** con la oficina, la fecha y la hora.
5. En el modo **Resérvala por mí**, Muse elige el primer horario y te pide el código que envíe la sede para confirmar. La cita solo existe cuando la sede emite el justificante.

Muse respeta un ritmo prudente (mínimo cada 10 minutos, una sesión cada vez). Si aparece un captcha o un bloqueo, te pide ayuda y no intenta saltarlo. Que la búsqueda funcione depende de que tu Muse admita tareas programadas con navegador. Si no las admite, Muse te lo dirá y puedes seguir los pasos a mano.

Si ya habías añadido CitaLibre, pide a Muse que actualice las herramientas del conector. Deben aparecer `buscar_cita_automatica`, `preparar_solicitud` y `contar_citas_visibles`.

### Si prefieres hacerlo tú en la sede

1. Revisa que la dirección sea `icp.administracionelectronica.gob.es`. Selecciona **Barcelona** como provincia y busca el trámite. La oficina que has indicado es una preferencia. Comprueba qué opciones aparecen.
2. Lee los requisitos, identifícate en la sede y pulsa **Solicitar cita**. Si estás en el navegador de Muse, usa **Tomar el control del navegador** antes de introducir datos. Muse puede ver la página compartida. También puedes abrir la sede en tu navegador personal fuera de Muse.
3. Comprueba la oficina. Cuando la sede ofrezca fechas y horas, puedes pedirle a Muse «Cuenta los horarios que ves ahora». Para ello debe poder ver la pantalla de resultados con tu permiso. Si la has abierto fuera de Muse, puedes usar el [contador privado](https://citalibre.pages.dev/#contador) o compartir solo las fechas y horas seleccionables.
4. **Elige una hora y confirma en la sede.** Guarda el justificante que emita la Administración. Si tienes dudas, revisa las citas confirmadas antes de iniciar otro intento.

Meta explica cómo [añadir conectores personalizados](https://www.meta.com/es-es/help/superintelligence/1687253048996149/) y [usar el navegador compartido](https://www.meta.com/es-es/help/superintelligence/2124746764949121/). Estas capacidades dependen del cliente y los permisos de Muse. El conector por sí solo no tiene acceso a tu navegador.

### Si pides el NIE en Manresa

El [directorio de la Policía](https://sede.policia.gob.es/portalCiudadano/_es/dependencias_localizador_accesible_servicios.php?tipod=4) incluye la asignación de NIE en la comisaría de **C/ Soler i March, 5, Manresa**. Comprueba siempre la oficina del justificante. Para la cita, consulta los [requisitos de la Policía](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_asignacion_nie.php), el [modelo EX-15](https://www.inclusion.gob.es/documents/d/migraciones/ex15-formulario-nie-y-certificados) y la [tasa 790, código 012](https://sede.policia.gob.es/Tasa790_012/). Concertar la cita y solicitar la asignación del NIE son dos pasos distintos.

## Cuántas citas hay

La [documentación técnica de Cita Previa](https://administracionelectronica.gob.es/ctt/citaprevia) explica que, según la provincia y el trámite, el sistema puede enseñar la primera cita, las tres primeras, tres a partir de una hora o un calendario. **El número de horarios de una pantalla puede ser inferior al total de plazas.** CitaLibre cuenta combinaciones distintas de fecha y hora para la misma consulta.

| Qué hay en la pantalla | Qué puede decir Muse |
| --- | --- |
| Horarios seleccionables | Cuántos horarios distintos se ven en esa consulta |
| Un mensaje expreso de que no hay citas | Cero horarios para esa consulta |
| Sesión caducada, bloqueo, opciones contradictorias o pantalla sin leer | Sin comprobar |
| Una cita confirmada | El justificante lo emite la sede, fuera del MCP |

CitaLibre es un asistente independiente. La única referencia para la disponibilidad es el resultado de la [sede de Extranjería](https://mptmd.sede.gob.es/pagina?id=Extranjeria-cita-previa-extranjeria). El servidor no recibe tu sesión, no dispone de un inventario oficial y no verifica por su cuenta el origen de los horarios que le pasan. No usamos índices de otras webs, datos ficticios ni estimaciones. Hay un [borrador para solicitar acceso autorizado a la agenda](docs/consulta-integracion-icp.md). Para incidencias del trámite, consulta la [ayuda oficial](https://mptmd.sede.gob.es/pagina?id=ayuda_cita_previa).

## Privacidad y extensión opcional

- Para la búsqueda automática le das tus datos a Muse, que los escribe en la sede. **CitaLibre nunca los recibe**: el conector rechaza cualquier campo personal. Los datos quedan sujetos a la política de privacidad de Muse. Si prefieres no dárselos, usa el modo guiado y escríbelos tú en la sede.
- El contador de la web procesa el texto en tu dispositivo y borra la entrada al contar. **Copiar resultado para Muse** prepara únicamente los horarios reconocidos o el mensaje de falta de citas. Tú decides si lo pegas en el chat.
- En Chrome o Brave para ordenador puedes [descargar la extensión](https://citalibre.pages.dev/citalibre-extension.zip). Descomprime el ZIP, abre la gestión de extensiones, activa el modo de desarrollador y elige **Cargar descomprimida**. Vuelve a CitaLibre y pulsa **Abrir la sede oficial**. No hace falta instalarla para usar Muse.
- La [extensión](pages/extension) está limitada al dominio de ICP. Mantiene preferencias por pestaña durante 20 minutos, detecta controles compatibles con fechas y horas y deja las acciones en manos de la persona. Las pantallas pueden cambiar. Si no reconoce un calendario, comprueba los resultados en la propia sede.
- El Worker procesa las llamadas al conector sin base de datos ni registros de aplicación con el contenido de las solicitudes. El cliente de chat, el navegador y la infraestructura de alojamiento tienen sus propias políticas.

### Consultar el paso sin cambiar de pestaña

Después de instalar la extensión, abre la sede en **una sola pestaña normal**. Desde otra pestaña, pulsa el icono de CitaLibre y luego **Consultar paso**. Funciona aunque hayas abierto la sede por tu cuenta. En incógnito está desactivado.

El panel solo tiene en cuenta las páginas que responden. Si responden varias, te pide que dejes una sola abierta. Si el navegador ha puesto la página en pausa, vuelve a la sede y comprueba el paso allí.

El panel solo identifica los desplegables públicos de provincia, trámite u oficina. **No indica si hay citas disponibles.** No cambia de pestaña, no rellena ni envía formularios y no guarda el paso ni datos de la cita. Para pedir una respuesta, la extensión crea una señal local aleatoria que borra de inmediato, sin enviar nada a la red.

La guía que aparece en la sede funciona por separado y puede contar los horarios visibles. Instalar la extensión no da permiso para acceder a la agenda de la Administración.

## API y MCP

| Acceso | Función |
| --- | --- |
| `POST /mcp` | MCP mediante Streamable HTTP, sin autenticación |
| [GET /busqueda?tramite=nie&municipio=Manresa&modo=avisar](https://citalibre.pages.dev/busqueda?tramite=nie&municipio=Manresa&modo=avisar) | Equivalente a `buscar_cita_automatica`. Devuelve el plan de búsqueda periódica para Muse (`cada_minutos` entre 10 y 120, `modo` `avisar` o `reservar`) |
| [GET /openapi.json](https://citalibre.pages.dev/openapi.json) | Descripción OpenAPI para clientes REST |
| [GET /solicitud?tramite=nie&municipio=Manresa](https://citalibre.pages.dev/solicitud?tramite=nie&municipio=Manresa) | Equivalente a `preparar_solicitud`. Devuelve el enlace de ICP, el siguiente paso y el momento de ceder el control |
| `POST /recuento` | Equivalente a `contar_citas_visibles`. Acepta hasta 100 horarios en formato `DD/MM/AAAA HH:MM` o el mensaje explícito `No hay citas disponibles` |
| `GET /avisos` y `consultar_avisos` | Compatibilidad para clientes antiguos. Devuelven la guía de actualización con `aviso: null` |

La herramienta de preparación admite los trámites `nie`, `huellas`, `recogida`, `ue`, `regreso`, `invitacion`, `concordancia` y `otro`. Para continuar una solicitud ya abierta, indica `pantalla` según el esquema del conector. El fragmento del enlace de ICP transmite preferencias a la extensión opcional. Sin ella, las opciones se seleccionan a mano.

El recuento distingue `lectura: usuario` de `lectura: navegador_muse`. Ambos son datos aportados al conector. `citas_visibles` es un número o `null` si falta información. `total_citas` se mantiene en `null`. El recuento devuelve `accion_muse`: `avisar_ya`, `seguir_buscando` o `revisar_pantalla`. El servidor no accede a la sede ni guarda nada: la búsqueda y la reserva las hace Muse en su navegador.

## Desarrollo y despliegue

El [Worker](pages/_worker.js) se despliega desde GitHub en Cloudflare Pages. Configura la rama `main`, preset `None`, directorio raíz vacío, comando `exit 0` y salida `pages`. No hace falta configurar credenciales de un modelo.

Con Node.js 22 o superior, ejecuta desde la raíz del repositorio los comandos que necesites.

```sh
node --test test/pages.test.mjs cita-extranjeria/test/base.test.mjs
npm install --no-save --ignore-scripts --package-lock=false jsdom@26.1.0
node --test cita-extranjeria/test/dom.mjs
python3 scripts/empaquetar.py
npx wrangler pages dev pages
```

Regenera el ZIP antes de publicar cambios en `pages/extension`. Las pruebas de formularios usan datos de prueba aislados. No acceden a una sesión personal ni consumen plazas. Para contrastar la estructura inicial del portal se usaron las [pantallas públicas documentadas por Reforma Digital](https://github.com/samuelcorsan/reforma-digital/tree/f815adfdc0aca62dd657ff198e51c442de4385e1/sites/extranjeria) durante el desarrollo. Esa referencia no interviene en las consultas.
