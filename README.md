<p align="center">
  <img src="pages/manresa.svg" width="380" alt="El Pont Vell y la Seu de Manresa">
</p>
<h1 align="center">CitaLibre</h1>
<p align="center">
  Consulta cuándo se detectaron citas de Extranjería en la provincia de Barcelona y pide a Muse que te avise.
</p>
<p align="center">
  <a href="https://citalibre.pages.dev/">Abrir CitaLibre</a> ·
  <a href="#conectar-muse">Conectar Muse</a> ·
  <a href="#datos-y-cobertura">Datos y cobertura</a> ·
  <a href="#api-y-mcp">API y MCP</a> ·
  <a href="cita-extranjeria/README.md">Asistente local</a>
</p>

> **Una detección indica que una fuente vio citas en un momento concreto.** Al recibir el aviso, comprueba si aún quedan en la [sede oficial](https://icp.administracionelectronica.gob.es/icpplus/index.html). Introduce allí tus datos personales.

## Pedir un aviso

1. Abre [CitaLibre](https://citalibre.pages.dev/) y elige el trámite. Para huellas también puedes elegir el municipio.
2. Pulsa **Que me avise** o **Preguntar ahora**. Copia el mensaje y pégalo en Muse.
3. Si has pedido seguimiento, espera a que Muse confirme que ha creado la tarea. Puedes cambiar la frecuencia o la duración en el mensaje.

Para buscar huellas en Manresa puedes escribir directamente a Muse con el conector activado.

> Consulta CitaLibre ahora y cada 15 minutos durante 24 horas. Avísame si detectan citas nuevas para huellas en Manresa. Incluye la hora y el enlace oficial. Confírmame si puedes programarlo.

Para el NIE las fuentes indican la provincia. Si buscas Manresa, tendrás que comprobar la oficina en la sede.

> Avísame si CitaLibre detecta citas para pedir el NIE en la provincia de Barcelona. Quiero comprobar si hay alguna en Manresa.

## Conectar Muse

En la web, abre **Cómo conectar CitaLibre a Muse** y pulsa **Copiar solicitud de conexión**. Pégala en el chat. La solicitud incluye el MCP y la [descripción de la API](https://citalibre.pages.dev/openapi.json) para clientes REST. Consulta la ayuda de Meta sobre [conectores personalizados](https://www.meta.com/help/superintelligence/1687253048996149/) y [tareas programadas](https://www.meta.com/help/superintelligence/1484325780075655/).

| Campo | Valor |
| --- | --- |
| Nombre | CitaLibre |
| URL | `https://citalibre.pages.dev/mcp` |
| Transporte | Streamable HTTP |
| Autenticación | Ninguna |
| Herramienta | `consultar_avisos` |

Si ya usabas una versión anterior, actualiza las herramientas del conector para que Muse lea los nuevos campos. El mensaje de la web también incluye un enlace de lectura directa a los datos. El cliente debe admitir la herramienta MCP o poder leer ese enlace.

**Muse se encarga de volver a consultar y de enviar el aviso.** El conector responde cuando se le pregunta. No almacena teléfonos, conversaciones ni suscripciones. Pegar un mensaje o visitar la web no activa por sí solo el seguimiento.

## Datos y cobertura

| Trámite | Código | Ámbito disponible |
| --- | --- | --- |
| Asignación de NIE | `nie` | Provincia de Barcelona |
| Toma de huellas para la TIE | `huellas` | Provincia y 22 municipios, incluido Manresa |
| Recogida de la TIE | `recogida` | Provincia |
| Certificado de registro de ciudadano de la UE | `ue` | Provincia |
| Autorización de regreso | `regreso` | Provincia |

- El [índice de disponibilidad de citas de extranjería de CitaEx](https://citaex.com/disponibilidad-citas) publica las últimas detecciones por categoría en un [archivo JSON](https://api.citaex.com/api/availability-index). CitaLibre consulta NIE, huellas y regreso. Usa los registros de oficina para localizar detecciones de huellas y descarta la categoría amplia TIE para las consultas de recogida.
- [HayCita](https://haycita.es/datos) publica un [CSV de aperturas de agenda](https://haycita.es/disponibilidad.csv) por provincia y trámite bajo licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). CitaLibre filtra Barcelona, normaliza las fechas y compara la última detección con la de CitaEx. El proveedor indica 30 minutos de retraso en los datos públicos.

Son fuentes independientes con cobertura parcial. Pueden tardar en actualizarse y no ver todos los huecos. Una detección no equivale a una plaza única. Si la fuente solo indica la provincia, CitaLibre no la atribuye a Manresa. La hora se muestra en horario de Madrid.

## API y MCP

- [Consultar NIE en Barcelona](https://citalibre.pages.dev/avisos?tramite=nie)
- [Consultar huellas en Manresa](https://citalibre.pages.dev/avisos?municipio=Manresa&tramite=huellas)
- [Consultar recogida de TIE en Barcelona](https://citalibre.pages.dev/avisos?tramite=recogida)

`GET /avisos` admite `tramite`, `municipio` y `provincia`. Sin filtros, consulta NIE en toda la provincia de Barcelona. En MCP se requieren `municipio` y `tramite`. Usa `Toda la provincia de Barcelona` para el ámbito provincial y `Barcelona` para la ciudad.

```sh
curl -sS https://citalibre.pages.dev/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"consultar_avisos","arguments":{"municipio":"Manresa","tramite":"huellas"}}}'
```

| Estado | Interpretación para el agente |
| --- | --- |
| `aviso_reciente` | La detección tiene menos de una hora. Enviar una sola vez por `aviso.id`, con fuente, hora y sede oficial. |
| `sin_novedades` | El resultado reciente ya se había comunicado, o es anterior al último aviso enviado. |
| `sin_avisos_recientes` | Sin detecciones recientes en los datos disponibles. Puede haber citas en la sede. |
| `sin_desglose` | Sin datos para esa selección. Pedir permiso para ampliar la zona. |
| `consulta_parcial` | Falló una fuente y el resto no aporta un aviso reciente. |
| `fuente_no_disponible` | No se pudo comprobar el ámbito solicitado. REST devuelve HTTP 503 y MCP indica `isError`. |

Para evitar duplicados, envía el último `aviso.id` comunicado en el campo opcional `ultimo_aviso` de la siguiente consulta. Consérvalo por municipio y trámite, aunque una consulta posterior no tenga resultados. El identificador se valida para la misma selección tanto en MCP como en REST.

Solo `aviso` puede originar una notificación. `ultima_deteccion` y `contexto_provincial` aportan información de referencia. Los resultados incluyen la fecha del índice y la hora de consulta de cada fuente. El Worker reutiliza las lecturas durante cinco minutos para CitaEx y diez para HayCita. Una actualización tardía podría llegar fuera de la ventana de una hora.

## Desplegar en Cloudflare Pages

Conecta el repositorio a Pages con la rama `main`, el preset `None`, el comando `exit 0` y el directorio de salida `pages`. Deja vacío el directorio raíz. El [Worker](pages/_worker.js) no requiere claves de API, base de datos ni un modelo propio.

Con Node.js 22.7 o posterior, ejecuta desde la raíz las pruebas y, si quieres, arranca el servidor local.

```sh
node --test test/*.test.mjs cita-extranjeria/test/base.test.mjs
npx wrangler pages dev pages
```

El [asistente de escritorio](cita-extranjeria/README.md) ofrece herramientas distintas para abrir la sede, preparar enlaces y gestionar recordatorios locales. La web y el MCP público funcionan sin instalarlo.
