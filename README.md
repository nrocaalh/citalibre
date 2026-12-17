<p align="center">
  <img src="pages/icon.svg" width="64" alt="">
</p>
<h1 align="center">CitaLibre</h1>
<p align="center">
  Prueba si Muse puede consultar un aviso de Extranjería en Manresa y volver a consultarlo cuando cambie.
</p>
<p align="center">
  <a href="#desplegar-en-cloudflare-pages">Desplegar en Cloudflare</a> ·
  <a href="#probar-el-conector-en-muse">Probar en Muse</a> ·
  <a href="#api-y-mcp">API y MCP</a> ·
  <a href="cita-extranjeria/README.md">Asistente local</a>
</p>

![Simulador de CitaLibre con la configuración del conector, el mensaje para Muse y el código de verificación](docs/simulador.png)

> [!IMPORTANT]
> **Todos los avisos son ficticios.** CitaLibre no consulta la disponibilidad oficial ni reserva citas. No envíes documentos, números de identidad ni credenciales.

## Desplegar en Cloudflare Pages

En la cuenta de Cloudflare donde quieras publicar la demo, crea un proyecto **Pages** con integración de Git. Autoriza el acceso al repositorio privado `nrocaalh/citalibre` y selecciónalo.

| Campo | Valor |
| --- | --- |
| Rama de producción | `main` |
| Framework preset | `None` |
| Build command | `exit 0` |
| Build output directory | `pages` |
| Root directory | Dejar vacío |

Guarda y despliega. Abre la URL de producción que te asigne Cloudflare. La página genera la dirección del conector a partir de ese dominio. La captura muestra una dirección de ejemplo.

Solo se publica la carpeta [`pages/`](pages/). Contiene la web y el [Worker](pages/_worker.js) que atiende la API y el conector. Muse aporta el modelo. El servidor funciona sin claves de API, base de datos ni variables de entorno.

## Probar el conector en Muse

1. **Conecta el servidor.** Selecciona **Conector MCP**, copia la URL que termina en `/mcp` y añádela en Muse como conector de tipo **Streamable HTTP** sin autenticación, si tu versión lo permite.
2. **Prueba una consulta inmediata.** Elige **Ahora**, pulsa **Copiar mensaje** y pégalo en Muse. Comprueba que devuelve `aviso_simulado` y el mismo código de ocho caracteres que ves en la web.
3. **Prueba el seguimiento.** Elige **En 3 minutos** y envía el nuevo mensaje enseguida. El primer resultado debe ser `pendiente`. El mensaje pide a Muse que repita la consulta una vez, cuatro minutos después.
4. **Compara los resultados.** El código cambia cuando aparece el aviso. La web se actualiza sola y también puedes pulsar **Comprobar**. El segundo código debe coincidir con el de la web mientras el aviso esté activo.

El plazo empieza al configurar la prueba. Cambiar una opción, recargar la página o pulsar **Nueva prueba** genera otro identificador. Mantén abierta la misma prueba hasta terminar.

| Tiempo desde el inicio de la prueba de 3 minutos | Estado |
| --- | --- |
| Antes del minuto 3 | `pendiente` |
| Desde el minuto 3 hasta justo antes del 13 | `aviso_simulado` |
| A partir del minuto 13 | `caducado` |

**¿Muse no vuelve a consultar?** El servidor solo responde a peticiones. La segunda consulta y el envío del aviso dependen de que Muse pueda usar el conector en una tarea programada. Para probar únicamente la lectura de JSON, elige **Enlace web**.

## API y MCP

| Ruta | Uso |
| --- | --- |
| `GET /` | Configura la prueba y genera el mensaje. |
| `GET /avisos` | Devuelve el estado y el código en JSON. |
| `POST /mcp` | Expone la herramienta de lectura `consultar_avisos` mediante JSON-RPC. |

Ejemplo de consulta inmediata desde una terminal. Sustituye el dominio por el de tu proyecto.

```sh
BASE="https://tu-proyecto.pages.dev"
curl "$BASE/avisos?tramite=huellas"
curl "$BASE/mcp" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"consultar_avisos","arguments":{"tramite":"huellas"}}}'
```

Ambas consultas devuelven el mismo código para los mismos argumentos y estado. En MCP, los datos están en `result.content[0].text` como texto JSON.

<details>
<summary>Parámetros opcionales de la simulación</summary>

| Parámetro | Valores admitidos |
| --- | --- |
| `provincia` | `Barcelona` |
| `municipio` | `Manresa` |
| `tramite` | `nie` (por defecto), `huellas` o `recogida` |
| `prueba` | 16 caracteres hexadecimales en minúsculas. La web los genera al iniciar cada prueba. |
| `desde` | Instante de activación en segundos Unix. El valor predeterminado `0` activa una prueba inmediata sin caducidad. |

El identificador y el código son públicos. Sirven para comparar respuestas y no autentican a nadie. El Worker calcula cada respuesta al recibir la petición, sin guardar suscripciones.

</details>

## Desarrollo local

Desde la raíz del repositorio, con Node.js 22 o superior y npm, ejecuta la web con el Worker.

```sh
npx wrangler pages dev pages
```

Abre la dirección local que indique Wrangler. Para conectar un cliente externo como Muse, usa una URL pública accesible desde ese cliente.

### Asistente de escritorio

La carpeta [`cita-extranjeria/`](cita-extranjeria/README.md) incluye un asistente independiente para preparar enlaces, crear recordatorios de calendario y abrir la sede oficial en tu equipo. También ofrece MCP local por `stdio` y una extensión opcional para Chrome o Brave.

```sh
node cita-extranjeria/cita.mjs demo
```

La demo local usa datos ficticios y no abre el navegador. Consulta la [guía del asistente](cita-extranjeria/README.md) para configurarlo.
