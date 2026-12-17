# CitaLibre · Asistente local de Extranjería

[← Volver a CitaLibre](../README.md) · [Conectar el MCP público a Muse](../README.md#conectar-muse)

Abre la sede oficial a una hora de tu elección y prepara el trámite en el navegador. Incluye un CLI, un servidor MCP local y una extensión opcional para Chrome o Brave. Se ejecuta con Node.js 22 o superior, sin instalar paquetes de producción.

**El aviso recuerda cuándo entrar.** No acredita que se hayan liberado citas. El jueves es una preferencia configurable. La hora de apertura de plazas no está verificada. La persona solicita, elige y confirma su cita en la sede.

## Empezar

Conserva el repositorio completo. La herramienta comparte el catálogo de [la extensión](../pages/extension) con el MCP público. Abre una terminal en esta carpeta y ejecuta los comandos por separado.

```sh
node --version
node cita.mjs lista
node cita.mjs
```

El menú pide el trámite, la provincia y la acción. No introduzcas documentos, contraseñas, nombres ni códigos SMS en el CLI o en el chat.

### Ejemplo para un jueves

Los ejemplos usan las 10:00 como hora ficticia. Cámbiala por la hora en la que quieras entrar. Todos los horarios se calculan en **Europe/Madrid**, también desde otro huso horario.

```sh
node cita.mjs plan --provincia Barcelona --tramite huellas --dia jueves --hora 10:00
node cita.mjs esperar --provincia Barcelona --tramite huellas --dia jueves --hora 10:00 --antes 5
```

El primer comando solo calcula la fecha. El segundo espera hasta las 09:55 y abre una vez el navegador predeterminado. A las 10:00 la terminal emite una señal si tiene el sonido activado. El equipo debe seguir encendido, con sesión gráfica, sin suspensión y con el proceso abierto. Pulsa Ctrl+C para cancelar la espera. Si la hora ya ha pasado, se elige el siguiente jueves. Si quedan menos de cinco minutos, se abre enseguida. Los márgenes admitidos van de 0 a 15 minutos. La sesión de la sede podría caducar mientras esperas.

### Otras acciones

```sh
node cita.mjs lista
node cita.mjs abrir --provincia Girona --tramite ue
node cita.mjs enlace --provincia Barcelona --tramite nie
node cita.mjs calendario --provincia Barcelona --tramite nie --hora 10:00 --semanal --archivo jueves.ics
```

Abre el archivo de calendario e impórtalo en tu aplicación. El aviso semanal incluye un enlace a la sede que debes pulsar. Quita `--semanal` para crear un solo aviso. El CLI no modifica calendarios ni instala tareas en segundo plano. Para otra persona, comparte el enlace generado o el archivo de calendario y deja que se identifique en su dispositivo. La provincia y el tipo de trámite son visibles en el enlace o se pueden deducir de él.

| Código | Preferencia |
| --- | --- |
| nie | Asignación de NIE general |
| huellas | Toma de huellas para la TIE |
| recogida | Recogida de la TIE |
| ue | Certificado de registro de ciudadano de la UE |
| regreso | Autorización de regreso |
| invitacion | Carta de invitación |
| concordancia | Certificado de concordancia |
| otro | Elegir manualmente entre los trámites de la oficina |

La lista es local y no garantiza que una oficina ofrezca ese trámite. Si necesitas una variante específica, usa `otro` y revisa la denominación en la sede.

## Extensión opcional para Chrome y Brave

1. Desde el navegador donde vayas a abrir el enlace, entra en `chrome://extensions` o `brave://extensions`.
2. Activa el modo de desarrollador, elige **Cargar descomprimida** y selecciona la carpeta [`pages/extension`](../pages/extension) del repositorio.
3. Usa el enlace de `node cita.mjs enlace` en ese navegador. Si es el predeterminado, también puedes usar `abrir` o `esperar`.
4. Comprueba que ves la barra «CitaLibre». Revisa la provincia, elige la oficina y verifica el trámite. La barra deja sin marcar las opciones dudosas. Si una selección no se refleja o la web pide un subtrámite, usa el desplegable oficial.
5. Pulsa los botones de la sede, lee los requisitos, identifícate y solicita cita personalmente. La barra cuenta las fechas y horas seleccionables que reconoce. Puedes copiar únicamente los horarios para Muse. El total de plazas sigue siendo desconocido. Elige y confirma en la sede. Conserva el justificante oficial.

La extensión no hace clic, no envía formularios y no consulta ni refresca la página. Lee las opciones ya visibles. La detección es orientativa y requiere controles compatibles con fecha y hora. No detecta todos los calendarios, textos o cambios del portal. Comprueba siempre la pantalla oficial, incluso si la barra no reconoce el resultado.

Sin la extensión, el CLI, el calendario y MCP funcionan igualmente. Los desplegables se completan a mano. Si el navegador elimina el fragmento del enlace, usa la sede directamente. Si la web muestra un control de acceso o un bloqueo, sigue sus indicaciones.

## Conectar a Hermes o Codex

Desde esta carpeta, en macOS o Linux, registra el servidor solo en el cliente que quieras usar. Conserva la carpeta en su ubicación definitiva.

```sh
hermes mcp add cita-local --command "$(command -v node)" --args "$PWD/cita.mjs" mcp
hermes mcp test cita-local
```

```sh
codex mcp add cita-local -- "$(command -v node)" "$PWD/cita.mjs" mcp
```

También puedes utilizar el comando de Node y los argumentos `["/ruta/absoluta/cita.mjs", "mcp"]` en cualquier cliente MCP por stdio. El navegador se abre en el ordenador que ejecuta el servidor. Si el agente corre en un VPS, usa `preparar_enlace` y abre el enlace en tu dispositivo.

> Prepara un enlace para toma de huellas en Barcelona. Calcula un aviso para el jueves a las 10:00 hora de Madrid, cinco minutos antes. Muéstrame la fecha sin activar nada.

| Herramienta | Efecto |
| --- | --- |
| listar_tramites | Muestra las 52 opciones territoriales y el catálogo local. |
| preparar_enlace | Devuelve la URL sin abrir el navegador. |
| calcular_aviso | Calcula la fecha sin iniciar la espera. |
| abrir_sede | Solicita una apertura inmediata en el navegador predeterminado. |
| programar_aviso | Mantiene una espera en memoria y abre el navegador una vez. |
| estado_aviso | Devuelve el estado del temporizador local. |
| cancelar_aviso | Cancela el temporizador activo. No anula citas. |

Solo hay un temporizador activo por proceso MCP. Si el cliente cierra el proceso, el temporizador se pierde. Para avisos semanales utiliza el archivo de calendario. El estado de MCP no refleja la disponibilidad ni el resultado de una reserva.

## Privacidad y límites

El proyecto no recoge credenciales ni documentos y no envía información a servicios de terceros. La extensión solo se ejecuta en el dominio oficial de ICP. Al abrir el enlace, el fragmento indica provincia, código de trámite y, si procede, el instante del aviso. La barra usa memoria de sesión por pestaña durante 20 minutos. Puedes desactivarla con su botón. El navegador, tu calendario y tu cliente MCP pueden conservar sus propios historiales.

Proyecto independiente. La sede advierte sobre el acceso automatizado sin autorización, la interferencia y la elusión de controles. Este asistente no realiza sondeos, búsquedas en segundo plano, reservas ni reintentos. Tampoco resuelve CAPTCHA, Cl@ve o SMS.

- [Cita previa de Extranjería](https://icp.administracionelectronica.gob.es/icpplus/index.html)
- [Aviso legal de ICP en Barcelona](https://icp.administracionelectronica.gob.es/icpplustieb/avisolegal)
- [Punto de Acceso General](https://administracion.gob.es/informacion/solicitar-cita-previa)
- [Asignación de NIE en la Policía Nacional](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_asignacion_nie.php)

## Verificación

Se contrastaron manualmente las pantallas públicas de Barcelona hasta la identificación, sin introducir datos. El ZIP de la extensión se probó en un perfil temporal de Chrome con copias locales de las pantallas públicas y formularios de prueba. No se verificó una reserva real ni se instaló la extensión en el perfil habitual de un usuario. Los cambios de la sede pueden exigir ajustes en los selectores y las etiquetas.

```sh
node --test test/base.test.mjs
```

Las pruebas adicionales de DOM usan jsdom como dependencia de prueba opcional. Para ejecutarlas en una copia de desarrollo puedes usar los siguientes comandos.

```sh
npm install --no-save --ignore-scripts --package-lock=false jsdom@26.1.0
node --test test/dom.mjs
```
