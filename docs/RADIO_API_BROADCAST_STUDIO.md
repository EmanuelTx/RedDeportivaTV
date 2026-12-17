# RedDeportiva Radio — guía de integración con RDTV Broadcast Studio

Versión definitiva de la API (rama `radio-en-vivo`, diciembre 2026). Está escrita para que otra
sesión de Claude implemente la integración en Broadcast Studio **sin suponer nada**.
El plan de trabajo, los límites y los criterios de aceptación están en `RADIO_TRASPASO_BROADCAST_STUDIO.md`.

**Estado al escribir esto:**

| Pieza | Estado |
|---|---|
| API `/api/radio/control` | Hecha. Probada de punta a punta contra la base de PRUEBAS: clave válida, inventada, mal formada, revocada, acción inexistente y datos fuera de rango. |
| FFmpeg (codificador) | Probado de verdad: MP3 64/96/128 kbps, captura DirectShow de Windows, cortes, servidor caído, red congelada y reconexión, contra **Icecast 2.5.0 real** en la PC (la red congelada, solo con el servidor simulado). Resultados completos: `RADIO_DIAGNOSTICO_FASE3.md`. |
| Icecast real | Probado **en esta computadora** (Icecast 2.5.0): calidad, latencia, cortes, 150 oyentes, 60 min. Falta en el servidor contratado. |
| vMix real | **Falta probar.** No se sabe todavía qué salida de audio de vMix conviene usar (ver §6). |
| Broadcast Studio | **No se modificó.** Su `CLAUDE.md` dice «No tocar la web lareddeportivatv.com ni su base de datos». Para integrar hace falta que el usuario **autorice expresamente** cambiar esa regla, solo para esta API. |

---

## 1. Qué hace cada parte

```
vMix ──(audio)──► dispositivo de audio de Windows ──► FFmpeg (lo lanza y vigila Broadcast Studio)
                                                         │  MP3 96 kbps
                                                         ▼
                                              Icecast  (VPS, https://radio.<dominio>/vivo)
                                                         │  audio directo a los oyentes
                                                         ▼
                                                    navegadores

vMix ──(TCP 8099, solo lectura, ya existe)──► Broadcast Studio ──HTTPS──► /api/radio/control
                                                 marcador, reloj, partido, prender/apagar, latido
                                                         ▼
                                           Supabase (tabla radio) ──► /api/en-vivo ──► la web
```

* El **audio nunca pasa** por Cloudflare ni por la API: va de FFmpeg a Icecast y de Icecast al oyente.
* La API solo lleva **datos** (marcador, reloj, partido, encendido, latido).
* **Son independientes**: si la API falla, la radio se sigue escuchando; si la radio falla, el video
  de YouTube no se entera. Broadcast Studio **nunca** debe detener FFmpeg por un error de la API.
* La web muestra «En vivo» solo si la radio está **prendida** (panel o `habilitar`) **y** Icecast
  confirma que recibe audio. No hay falsos «en vivo».

---

## 2. Credenciales (dos secretos distintos)

| Secreto | Para qué | Dónde se crea | Dónde lo guarda Broadcast Studio |
|---|---|---|---|
| **Clave de la API** `rdtvr_` + 64 hexadecimales | Llamar a `/api/radio/control` | Panel → Radio en vivo → «Claves para RDTV Broadcast Studio» → Crear clave (se ve **una sola vez**) | Administrador de credenciales de Windows, con `guardarCredencial('radio-api', …)` de `servidor/proteccion-windows.mjs` (ya existe en 1.8) |
| **Contraseña de emisión de Icecast** | Que FFmpeg pueda emitir | `icecast.xml` del VPS (`<source-password>`) | Igual: `guardarCredencial('radio-icecast', …)` |

Reglas:

* Nunca en el código, en `config/*.json`, en registros, en capturas ni en respuestas del servidor
  local. En pantalla se muestran enmascaradas (`rdtvr_3f9a…c21e`).
* FFmpeg solo acepta la contraseña de Icecast en su línea de comandos (en la URL o con la opción
  `-password` del protocolo icecast), y **otros procesos del mismo Windows pueden leer esa línea**. Es
  aceptable en la PC de transmisión porque la usa una sola persona, pero:
  * la contraseña de emisión debe ser exclusiva de la radio;
  * al registrar el comando en el historial de Broadcast Studio, reemplazarla por `***`;
  * lanzar FFmpeg con `spawn(ffmpeg, args, { windowsHide: true })`, sin shell.
* La base guarda solo la huella SHA-256 de la clave de la API. Hasta 5 claves vigentes. Al revocar
  una en el panel deja de funcionar al instante (respuesta 401).
* Si llega un 401, se pide al operador una clave nueva. **No reintentar** con la misma.

---

## 3. La API

Base: `https://lareddeportivatv.com/api/radio/control`

Para probarla localmente: `http://localhost:8140/api/radio/control`, con una clave creada en el panel
local, que usa el proyecto de PRUEBAS (ver §9).

* Autenticación: cabecera `Authorization: Bearer rdtvr_<64 hex>` en **todos** los pedidos.
* Es de servidor a servidor: sin CORS, nunca en caché (`Cache-Control: no-store`).
* Formato: JSON UTF-8. Cuerpo máximo 4 KB.
* Tiempo de espera recomendado por pedido: **8 s** (`AbortSignal.timeout(8000)`).

### 3.1 Leer el estado

```http
GET /api/radio/control
Authorization: Bearer rdtvr_…
```

### 3.2 Cambiar algo

```http
POST /api/radio/control
Authorization: Bearer rdtvr_…
Content-Type: application/json

{"accion": "marcador", "datos": {"local": 2, "visitante": 1}}
```

| `accion` | `datos` | Efecto |
|---|---|---|
| `estado` | `{}` | Igual que GET. |
| `partido` | `{"partido_id": "<uuid>" \| null, "local": "…", "visitante": "…", "titulo": "…"}`. Todos opcionales; solo cambia lo que se manda. | Partido de los catálogos de la web, o nombres libres (80/80/120 caracteres). Cambiar `partido_id` borra un gol «pendiente» (ver §7). Un uuid inexistente da 422. |
| `marcador` | `{"local": 0-99, "visitante": 0-99}`, o `{"local": null, "visitante": null}` para quitarlo | Marcador. La web lo muestra con el atraso configurado (§7). |
| `reloj` | `{"accion": "iniciar" \| "pausar" \| "fijar" \| "ocultar", "segundos": 0-36000, "periodo": "2T"}` | `iniciar`: corre desde el valor actual. `pausar`: congela. `fijar`: pone `segundos` (si corría, sigue corriendo desde ahí). `ocultar`: lo esconde. `periodo` es opcional. |
| `periodo` | `{"periodo": "1T" \| "ET" \| "2T" \| "Penales" \| null}` | Texto corto (24). |
| `habilitar` | `{"habilitada": true \| false}` | Prende o apaga la radio en la web. **Con `false` los oyentes ven «La transmisión terminó» enseguida.** No detiene FFmpeg. |
| `calidad` | `{"kbps": 64 \| 96 \| 128}` | Informa a la web la calidad que emite FFmpeg (para el cálculo «≈ MB por hora»). |
| `latido` | `{"estado": "texto (máx. 200)"}` | «Sigo vivo» del codificador. El panel muestra «Broadcast Studio avisó hace N s: …». |

No hay acciones para cambiar la dirección del audio, las claves ni los patrocinadores: eso solo se
hace en el panel. Una acción desconocida da 422.

### 3.3 Respuesta correcta (200)

Siempre la misma forma, con el estado **después** del cambio:

```json
{
  "ok": true,
  "estado": {
    "habilitada": true,
    "calidad_kbps": 96,
    "partido_id": "5b0c…-…",
    "local": null,
    "visitante": null,
    "titulo": null,
    "marcador": [2, 1],
    "retraso_marcador": 10,
    "periodo": "2T",
    "reloj": { "segundos": 1200, "desde": "2026-12-12T21:05:00.123+00:00", "visible": true },
    "servidor": { "comprobado_en": "2026-12-12T21:07:00+00:00", "recibe_audio": true, "oyentes": 37 },
    "actualizado_en": "2026-12-12T21:07:12.5+00:00"
  }
}
```

* `marcador`: `null` si no hay.
* `local`/`visitante`/`titulo`: los nombres **libres**. Con `partido_id`, la web usa los del partido.
* `reloj`: minuto actual = `segundos + (ahora − desde)` si `desde` no es `null`; si es `null`, está en pausa.
* `servidor`: lo actualiza Supabase **una vez por minuto** (puede atrasar hasta ~60 s). Para saber
  al instante si Icecast recibe audio, leer directamente `https://radio.<dominio>/status-json.xsl` (§5).
* `retraso_marcador`: segundos de atraso del marcador en la web (se configura en el panel).

### 3.4 Errores

Cuerpo siempre `{"error": "mensaje en español"}`.

| Código | Cuándo | Qué hace Broadcast Studio |
|---|---|---|
| 401 | Sin clave, mal formada, inventada o **revocada** | Dejar de llamar a la API. Estado «Clave de la web inválida o revocada». La radio sigue sonando. |
| 401 + `entorno_distinto: true` | (M9) Clave de otro entorno: `rdtvr_` contra la base de PRUEBAS o `rdtvp_` contra producción | No mandar nada. Estado «Entorno equivocado». |
| 409 + `ocupada: true`, `por`, `desde`, `desplazada` | (M9) Otra computadora tiene el control de la emisión | Dejar de mandar cambios (no pelear). Seguir con el audio. Ofrecer «Tomar el control» con confirmación. |
| 400 | JSON mal formado | Error de programación: registrar y no reintentar. |
| 405 | Método distinto de GET/POST | Ídem. |
| 413 | Cuerpo de más de 4 KB | Ídem. |
| 415 | POST sin `Content-Type: application/json` | Ídem. |
| 422 | Acción desconocida o datos fuera de rango (mensaje dice cuál) | No reintentar; registrar el mensaje. |
| 502 / 503 | La base no respondió o falta configuración | Reintentar con espera 2 → 4 → 8 → 16 → 30 s (máx.). |
| error de red / tiempo agotado | Sin Internet o la web caída | Igual que 502. Guardar **solo el último** marcador pendiente (no una cola). |

### 3.5 Una sola computadora controla la emisión (M9, aplicada solo en PRUEBAS el 16/12/2026)

* Cada pedido puede llevar `"emisor": { "id": "<uuid de la instalación>", "nombre": "Notebook RDTV", "tomar": true? }`.
  `id` es un UUID que Broadcast Studio genera una vez por instalación; `nombre` tiene como máximo 60 caracteres.
* La primera computadora que escribe toma el control. Cada escritura suya lo renueva. Vence a los **90 s** sin noticias.
* Otra computadora recibe **409** mientras el control esté vigente. Con `"tomar": true` (el operador lo confirmó), lo toma.
  La anterior queda en la lista de **desplazadas** y no lo recupera sola, ni siquiera vencido: necesita `tomar`.
* `"accion": "liberar"` o `habilitar false` de quien tiene el control lo liberan y limpian la lista de desplazadas.
* `estado` (GET o POST) nunca toma el control. Su respuesta incluye `entorno` (`pruebas`/`produccion`) y
  `emisor { nombre, desde, latido, vigente, propio, desplazada, vence_en }` (nunca el id).
* **Compatibilidad:** un pedido sin `emisor` (Broadcast Studio anterior a 1.12.1) funciona igual que antes mientras
  nadie tenga el control vigente; si alguien lo tiene, recibe 409.
* Claves: `rdtvp_…` las crea la base de PRUEBAS; `rdtvr_…` la de producción. Producción sigue sin M9 hasta aprobarla.
* Panel de la web → Radio: muestra «Emitiendo desde: X · último aviso hace N s» y un botón «Liberar» (con confirmación).

---

## 4. Qué enviar y cuándo

| Evento en Broadcast Studio | Llamada | Frecuencia |
|---|---|---|
| El operador inicia la radio | `calidad` → `partido` (si se conoce) → lanzar FFmpeg → al confirmar audio (§5): `habilitar true` | Una vez |
| Cambia el marcador leído de vMix (`#eventoMarcador` en `servidor/integracion.mjs`: `gol`, `correccion`, `reinicio`, `base`) | `marcador` con los dos valores **numéricos** | Solo cuando cambia (nunca cada 400 ms). Si el texto de vMix no es un número entero 0–99, no enviar. |
| Inicio, pausa o corrección del reloj | `reloj` | Solo en esos eventos. La web calcula el reloj sola. |
| Cambio de período | `periodo` (o dentro de `reloj`) | En el evento. |
| FFmpeg emitiendo | `latido` con p. ej. `"FFmpeg ok · 96 kbps · 1 h 12 min"` | Cada 60 s |
| El operador termina la radio | `habilitar false` → detener FFmpeg | Una vez |

El reloj de vMix (`Reloj.Text` del título del marcador) se puede leer igual que los goles. Para no
saturar, basta con mandar `reloj fijar` si la diferencia con el reloj de la web supera 3 s, revisando
como máximo una vez por minuto. Esto es opcional para la primera versión.

---

## 5. FFmpeg: emisión, estados y reconexión

### 5.1 Comando (probado con FFmpeg 9.0.2 en esta PC)

```text
ffmpeg -hide_banner -loglevel warning -nostdin
  -f dshow -audio_buffer_size 50 -i audio=<NOMBRE DEL DISPOSITIVO>
  -c:a libmp3lame -b:a 96k -ac 2 -ar 44100
  -content_type audio/mpeg -ice_name "RedDeportiva Radio" -ice_public 0
  -rw_timeout 10000000
  -f mp3 icecast://source:<CONTRASEÑA>@radio.<dominio>:<PUERTO>/vivo
```

* Pasarlo como **array** a `spawn` (sin shell). El nombre del dispositivo va en un solo argumento:
  `'audio=CABLE Output (VB-Audio Virtual Cable)'`.
* Calidad: `-b:a 64k -ac 1` (mono), `96k -ac 2` o `128k -ac 2`, la misma que se informe con `calidad`.
* `-rw_timeout 10000000` (microsegundos = 10 s): si la red se congela sin cortar la conexión, FFmpeg
  termina a los ~10 s (medido: 10,1 s). Sin esto puede quedar colgado para siempre.
* Prioridad baja para no quitarle procesador a vMix: tras lanzar, `wmic process where processid=<pid>
  CALL setpriority "below normal"`, o lanzarlo con `cmd /c start "" /belownormal /b /wait ffmpeg …`.
  Consumo medido: **1–1,5 % de un núcleo y 17 MB de RAM**.
* Listar dispositivos (para que el operador elija en Configuración):
  `ffmpeg -hide_banner -list_devices true -f dshow -i dummy`. Leer las líneas `"…" (audio)` de la
  salida de error.
* El **oyente** escucha siempre por HTTPS (Caddy, 443): por HTTP el iPhone no muestra logo ni partido en la
  pantalla de bloqueo (comprobado el 13/12/2026) y un sitio HTTPS no puede cargar audio HTTP.
* Cifrado de la emisión (FFmpeg → Icecast): detrás de Caddy (HTTPS 443) o puerto 8000 sin cifrar. **A definir con el servidor
  real.** Por el 8000 sin cifrar, la contraseña de emisión viaja legible, así que debe ser exclusiva de
  la radio. FFmpeg admite `-tls 1` en `icecast://`; está sin probar contra Caddy.

### 5.2 Cómo reconocer cada falla (mensajes reales de FFmpeg 9.0.2)

| Mensaje en la salida de error de FFmpeg | Causa | Acción |
|---|---|---|
| `Server returned 401 Unauthorized` | Contraseña de Icecast incorrecta | **No reintentar.** Estado «Contraseña de la radio incorrecta». |
| `Server returned 403 Forbidden` | El montaje sigue ocupado (la conexión anterior aún no venció, hasta 10 s) | Reintentar con espera. |
| `Connection to tcp://… failed` / `Error number -138` / `-10054` / `-10053` | Servidor caído, sin Internet o conexión cortada | Reintentar con espera. |
| `Could not find audio only device with name [...]` | El dispositivo de audio no existe (VB-Cable desinstalado, nombre cambiado) | **No reintentar.** Estado «No se encuentra la fuente de audio». |
| FFmpeg termina sin que nadie lo pida y sin mensaje claro | Otro | Reintentar con espera. |

### 5.3 Supervisor (lógica probada en `pruebas/entorno/radio/medir-ffmpeg.mjs`, función `supervisor`)

* Si FFmpeg termina **sin que el operador lo pida** y el error es reintentable: relanzar tras
  **2 s, luego 4, 8 y 15 s** (máximo 15). Si lleva **60 s estable**, la espera vuelve a 2 s.
* Detener a pedido del operador: marcar «detenido a propósito» **antes** de matar el proceso
  (`taskkill /PID <pid> /T /F`), para que el supervisor no lo relance.
* Al cerrar Broadcast Studio, cerrar FFmpeg. Nunca dejar procesos huérfanos.

Resultados medidos (FFmpeg real; **Icecast real** salvo donde dice «simulado»):

| Falla | Detección | Vuelta al aire |
|---|---|---|
| FFmpeg cerrado de golpe (Icecast real) | Icecast la ve en 0,3 s | 2,3 s (relanzado por el supervisor); el reproductor vuelve a sonar **solo** a los 3,3 s |
| Icecast caído 12 s (real) | FFmpeg termina en 0,2 s; la web deja de mostrar «al aire» en 0,16 s | FFmpeg reconecta 5,8 s después de que vuelve Icecast; el reproductor vuelve **solo** a los 8,8 s |
| FFmpeg cerrado de golpe (simulado) | el servidor la ve en 3 ms | 2,2 s (relanzado por el supervisor); el reproductor de la web vuelve a sonar **solo** a los 8,3 s |
| Servidor caído 12 s (simulado) | FFmpeg termina en ~150 ms | 5,5 s después de que vuelve el servidor; el reproductor vuelve **solo** 12,6 s después |
| Red congelada sin aviso (simulado) | 10,1 s (`-rw_timeout`) | 25 s desde el corte (incluye los 10 s de `source-timeout` de Icecast) |

### 5.4 Estados que Broadcast Studio debe mostrar

| Estado | Condición |
|---|---|
| **Apagada** | FFmpeg no corre y el operador no la inició. |
| **Conectando…** | FFmpeg recién lanzado; todavía no se confirmó el audio. |
| **Al aire · N oyentes** | `status-json.xsl` de Icecast muestra la fuente `/vivo` (revisar cada 10 s; `listeners` = oyentes). |
| **Reconectando (intento n, en s s)** | El supervisor espera para relanzar. |
| **Sin audio en el servidor** | FFmpeg corre pero Icecast no muestra la fuente durante más de 30 s. |
| **Revisar la fuente de audio** | Dispositivo no encontrado. No se reintenta. |
| **Contraseña de la radio incorrecta** | 401 de Icecast. No se reintenta. |
| **Web: clave inválida** | 401 de la API. Es independiente del audio: la radio puede estar «Al aire» igual. |

Lectura de `status-json.xsl`: `icestats.source` puede ser un objeto o un arreglo. Buscar el que tenga
`listenurl` terminado en `/vivo`. Si no hay `source`, no hay audio.

---

## 6. Fuente de audio en vMix (a confirmar en el vMix real)

Requisito: la radio debe llevar **el mismo audio** que la transmisión (relato + ambiente), **sin tocar**
la salida que va a YouTube.

* **Opción A, VB-Cable** (gratuito, VB-Audio). En vMix, *Settings → Audio Outputs*: mandar Master o un
  Bus dedicado (p. ej. Bus B) al dispositivo «CABLE Input». FFmpeg captura
  `audio=CABLE Output (VB-Audio Virtual Cable)`. Instalarlo requiere permiso de administrador y
  autorización del usuario.
* **Opción B**: si la versión de vMix ofrece un dispositivo de audio propio como salida externa,
  capturarlo sin instalar nada.
* Broadcast Studio **no cambia nada en vMix** (regla vigente: solo lectura). La salida de audio la
  configura el operador a mano, una vez.
* Comprobado en esta PC sin vMix: la captura DirectShow (`-f dshow`) de un dispositivo real de Windows
  («Mezcla estéreo») a MP3 96 kbps funciona.

---

## 7. Sincronía del marcador con el audio

El audio llega a los oyentes con atraso. Medido de punta a punta (FFmpeg → servidor → Edge), con el
oyente entrando **al empezar** la transmisión (Icecast real: 64 k 3,6–3,8 s · 96 k 2,3–2,4 s · 128 k 1,7 s):

| Calidad | Atraso medido | Arranque del reproductor |
|---|---|---|
| 64 kbps | 3,8 s | 4,1 s |
| 96 kbps | 2,4 s | 2,8 s |
| 128 kbps | 1,7 s | 2,1 s |

El navegador junta ~30 KB antes de empezar, por eso a menos kbps hay más atraso. Un Icecast real con
`burst-size` grande le suma atraso a quien entra a mitad de transmisión. Medido con Icecast real
(burst 32768): 64 k 7,8 s · 96 k 4,9 s · 128 k 7,6 s. Por eso el atraso del marcador es 10 s por defecto.

Para que nadie vea un gol en la web **antes de escucharlo**:

1. Al cambiar el marcador, Supabase guarda solo la hora del cambio (`marcador_cambio_en`, hora del
   servidor) y el marcador anterior.
2. La web sigue mostrando el anterior hasta `marcador_cambio_en + retraso_marcador` (configurable en el
   panel, 0 a 60 s, **10 por defecto**). Cada respuesta trae la hora del servidor (`ahora`), así que la
   hora mal puesta de un teléfono no lo afecta.
3. El reloj del partido en la web también se muestra atrasado ese mismo tiempo.
4. Broadcast Studio **no manda horas**: solo el marcador, apenas cambia. La hora la pone la base.

Limitaciones:

* Es un atraso fijo para todos. Un oyente con mala señal que acumuló más búfer puede escuchar el gol
  unos segundos **después** de verlo. Con 10 s (el atraso real medido llega a ~8 s) esto es poco probable.
* La web consulta el estado cada 20 s (pantalla a la vista) y la caché suma hasta 8 s más. En la
  práctica el gol aparece entre `retraso` y `retraso + 28` s después de cargarlo. Nunca antes.
* El operador de vMix ya carga el gol unos segundos después de que pasa, y eso suma margen.
* YouTube va con 10–30 s de atraso. El marcador de la web **no** se sincroniza con el video: se
  sincroniza con la radio.

---

## 8. Estadísticas de audiencia

* En vivo: `listeners` de `status-json.xsl`, o `estado.servidor.oyentes` de la API (por minuto).
* Históricas: Supabase registra cada minuto, mientras la radio está prendida, la cantidad de oyentes.
  Arma una «sesión» por emisión (inicio, fin, pico, promedio) que el panel muestra en «Estadísticas».
  Broadcast Studio no necesita hacer nada para esto.

---

## 9. Cómo probar la integración (sin tocar producción)

En la PC de desarrollo, carpeta `WEB REDDEPORTIVA/pruebas/entorno`:

1. `node servidor-local.mjs`: la web en `http://localhost:8140`, contra la base de **PRUEBAS**.
2. `node radio/icecast-simulado.mjs --puerto 8151`: servidor de radio simulado que acepta FFmpeg
   (usuario `source`, contraseña `fuente-local`, montaje `/vivo`) y responde `status-json.xsl` como
   Icecast. **Con Icecast real** (ya instalado en la PC de desarrollo): `node radio/icecast-local.mjs`
   (solo 127.0.0.1:8000; contraseña de emisión al azar, guardada en la carpeta privada
   `%LOCALAPPDATA%\RedDeportivaTV-dev\privado\icecast-local.json`, nunca en el repositorio).
3. Panel local `http://localhost:8140/admin/#/radio`:
   * Servidor de audio: `http://127.0.0.1:8151/vivo` y `http://127.0.0.1:8151/status-json.xsl`.
   * Crear una clave de prueba.
4. En Broadcast Studio: API base `http://localhost:8140/api/radio/control`, la clave de prueba, y el
   FFmpeg apuntando a `icecast://source:fuente-local@127.0.0.1:8151/vivo`.
5. Casos que deben pasar:
   * Inicio: la web pasa a «En vivo» y el panel muestra el latido.
   * Gol en el marcador de vMix (simulador de Broadcast Studio): la web lo muestra 10 s después (el atraso configurado).
   * Cerrar FFmpeg a mano: Broadcast Studio lo relanza y la web vuelve sola.
   * Detener el simulador 15 s: Broadcast Studio queda en «Reconectando» y vuelve solo.
   * Revocar la clave en el panel: Broadcast Studio muestra «Web: clave inválida» y la radio sigue
     sonando.
   * Contraseña de Icecast mala: «Contraseña de la radio incorrecta», sin reintentos.
   * Dispositivo inexistente: «Revisar la fuente de audio», sin reintentos.
   * Fin: `habilitar false`; la web muestra «terminó» y FFmpeg se cierra.
6. Recién después: prueba con vMix real y el Icecast del VPS (requiere autorización del usuario).

### Ejemplos con curl

```bash
curl -s http://localhost:8140/api/radio/control -H "Authorization: Bearer $RDTV_CLAVE"

curl -s -X POST http://localhost:8140/api/radio/control \
  -H "Authorization: Bearer $RDTV_CLAVE" -H "Content-Type: application/json" \
  -d '{"accion":"marcador","datos":{"local":2,"visitante":1}}'

curl -s -X POST http://localhost:8140/api/radio/control \
  -H "Authorization: Bearer $RDTV_CLAVE" -H "Content-Type: application/json" \
  -d '{"accion":"reloj","datos":{"accion":"fijar","segundos":2700,"periodo":"2T"}}'
```

### Esqueleto del cliente (Node ≥ 20, sin dependencias, igual que Broadcast Studio)

```js
// servidor/radio-web.mjs (propuesta)
import { leerCredencial } from './proteccion-windows.mjs';

const ESPERAS = [2, 4, 8, 16, 30];
export class RadioWeb {
  constructor(base) { this.base = base; this.pendiente = null; this.intento = 0; this.bloqueada = false; }
  async llamar(accion, datos = {}) {
    if (this.bloqueada) return { ok: false, motivo: 'clave' };
    const clave = await leerCredencial('radio-api');
    if (!clave) return { ok: false, motivo: 'sin-clave' };
    try {
      const r = await fetch(this.base, {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion, datos }),
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (r.ok) { this.intento = 0; return { ok: true, estado: cuerpo.estado }; }
      if (r.status === 401) { this.bloqueada = true; return { ok: false, motivo: 'clave' }; }
      if (r.status >= 500) return this.reintentar(accion, datos);
      return { ok: false, motivo: 'datos', error: cuerpo.error };   // 4xx: no reintentar
    } catch {
      return this.reintentar(accion, datos);                        // red / tiempo agotado
    }
  }
  reintentar(accion, datos) {
    // Solo el último cambio de cada acción importa: se pisa el pendiente anterior
    this.pendiente = { accion, datos };
    const espera = ESPERAS[Math.min(this.intento++, ESPERAS.length - 1)] * 1000;
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => { const p = this.pendiente; this.pendiente = null; if (p) this.llamar(p.accion, p.datos); }, espera);
    return { ok: false, motivo: 'reintentando', espera };
  }
}
```

(Si se mandan seguidas acciones distintas durante un corte, guardar un pendiente **por acción**:
`marcador`, `reloj`, `partido`.)
