# RedDeportiva Radio — instalación y puesta en marcha

Estado (12/12/2026): web, panel y API **probados** contra la base de PRUEBAS; **FFmpeg real**
probado (64/96/128 kbps, cortes y reconexión) contra **Icecast 2.5.0 real** en esta computadora
(resultados en `RADIO_DIAGNOSTICO_FASE3.md`). Falta probar con vMix real, en el servidor contratado
y en celulares reales (ver «Qué falta probar» al final).

## Cómo funciona

```
vMix (PC de transmisión)
  └─ salida de audio (Master o un Bus) ─► dispositivo virtual (VB-Cable o «vMix Audio»)
        └─ FFmpeg (prioridad baja, ~1–2 % de un núcleo) codifica MP3 96 kbps
              └─ envía a ► Icecast (servidor externo, HTTPS con Caddy)
                              ├─► oyentes: https://radio.<dominio>/vivo  (etiqueta <audio>)
                              └─► estado: /status-json.xsl  ◄─ Cloudflare (/api/en-vivo) y
                                                               Supabase pg_cron (estadísticas)
```

* **Mismo audio que la transmisión**: se toma de vMix, sin otro relator ni extracción de YouTube.
* **La web no se encarga del audio**: Cloudflare Pages no puede retransmitir audio en vivo; lo hace Icecast.
  La web solo muestra el reproductor y consulta si hay emisión.
* **«En vivo» real**: la web muestra «En vivo» solo si (a) la radio está prendida en el panel **y**
  (b) Icecast confirma que está recibiendo audio en el punto de montaje. Si Icecast no responde,
  la web muestra «no estamos al aire» (nunca un falso «en vivo»).

## 1. Servidor Icecast (una vez)

Requisitos: un VPS Linux pequeño (1 vCPU, 1–2 GB de RAM alcanzan para miles de oyentes; lo que
importa es el ancho de banda; ver `RADIO_COSTOS.md`). **Contratarlo requiere tu autorización.**

```bash
sudo apt update && sudo apt install -y icecast2 caddy
```

`/etc/icecast2/icecast.xml` (lo importante):

```xml
<limits>
  <clients>1200</clients>          <!-- máximo de oyentes + margen (Icecast trae 100) -->
  <sources>2</sources>
  <queue-size>524288</queue-size>
  <source-timeout>10</source-timeout>
  <burst-on-connect>1</burst-on-connect>
  <burst-size>32768</burst-size>   <!-- ráfaga al conectarse: ~2,7 s a 96 kbps. Más = arranca
                                        más rápido pero el oyente queda más atrasado -->
</limits>
<authentication>
  <source-password>CAMBIAR-POR-UNA-LARGA-Y-ALEATORIA</source-password>
  <admin-user>admin</admin-user>
  <admin-password>OTRA-DISTINTA</admin-password>
  <relay-password>OTRA-DISTINTA-MAS</relay-password>
</authentication>
<hostname>radio.lareddeportivatv.com</hostname>
<listen-socket><port>8000</port></listen-socket>
<mount type="normal">
  <mount-name>/vivo</mount-name>
  <max-listeners>1000</max-listeners>   <!-- con miles de oyentes: subir también LimitNOFILE del servicio -->
  <stream-name>RedDeportiva Radio</stream-name>
  <public>0</public>
</mount>
```

Las contraseñas **no** van al repositorio ni al panel: la de emisión solo vive en la PC de vMix.

HTTPS con Caddy (`/etc/caddy/Caddyfile`); Caddy obtiene el certificado solo:

```
radio.lareddeportivatv.com {
  reverse_proxy 127.0.0.1:8000 {
    flush_interval -1
  }
}
```

**DNS**: crear `radio` → IP del VPS (registro A). Es un cambio de DNS: **requiere tu autorización**.
Sin subdominio propio se puede usar la IP con un certificado de otro nombre (p. ej. un nombre
gratuito tipo `*.duckdns.org`), pero el subdominio es lo prolijo.

Probar: `https://radio.lareddeportivatv.com/status-json.xsl` debe responder JSON.

## 2. PC de vMix: capturar el audio y emitir

### 2.1 Sacar el audio de vMix (a verificar en el vMix real)

Opción A — **VB-Cable** (gratis, VB-Audio): instalar VB-Cable; en vMix → *Settings → Audio Outputs*,
mandar **Master** (o un **Bus** dedicado, p. ej. Bus B, si se quiere una mezcla distinta para la radio)
a «CABLE Input». FFmpeg captura «CABLE Output».

Opción B — **salida «External» de vMix**: algunas versiones exponen el dispositivo «vMix Audio» al
activar *External Output*. Si aparece, FFmpeg puede capturarlo sin instalar nada.

Para ver los nombres exactos de los dispositivos:

```powershell
ffmpeg -hide_banner -list_devices true -f dshow -i dummy
```

**No tocar** la salida de audio que va a YouTube: la radio usa una salida aparte (o el Master
duplicado), así un problema en la radio no afecta la transmisión de video.

### 2.2 Emitir con FFmpeg (recomendado)

FFmpeg es gratuito y de código abierto. Descargarlo de <https://www.gyan.dev/ffmpeg/builds/>
(versión «essentials») y descomprimirlo, p. ej., en `C:\RDTV\ffmpeg`.

`C:\RDTV\radio.bat` (es lo que hará Broadcast Studio cuando se integre; mientras tanto sirve a mano).
Se reconecta solo si se cae la conexión, con prioridad baja para no quitarle procesador a vMix:

```bat
@echo off
title RedDeportiva Radio (cerrar esta ventana para dejar de emitir)
set DISPOSITIVO=CABLE Output (VB-Audio Virtual Cable)
set DESTINO=icecast://source:CONTRASEÑA-DE-EMISION@radio.lareddeportivatv.com:8000/vivo
:otra_vez
start "" /b /belownormal /wait C:\RDTV\ffmpeg\bin\ffmpeg.exe -hide_banner -loglevel warning -nostdin ^
  -f dshow -audio_buffer_size 50 -i audio="%DISPOSITIVO%" ^
  -c:a libmp3lame -b:a 96k -ac 2 -ar 44100 ^
  -content_type audio/mpeg -ice_name "RedDeportiva Radio" -ice_public 0 ^
  -rw_timeout 10000000 -f mp3 "%DESTINO%"
echo Se corto la emision. Reintentando en 5 segundos...
timeout /t 5 /nobreak >nul
goto otra_vez
```

* Los parámetros de codificación y `-rw_timeout` están **probados** (FFmpeg 9.0.2). La captura
  `-f dshow` se probó con un dispositivo real de Windows; con VB-Cable y vMix falta probar.
* Calidad: `-b:a 64k` / `96k` / `128k` (y elegir la misma en el panel). 96 kbps es el equilibrio
  recomendado (voz clara + ambiente, ≈43 MB por hora por oyente).
* Para enviar cifrado por el puerto 443 de Caddy: `icecast://…@radio.lareddeportivatv.com:443/vivo`
  con la opción `-tls 1` (a verificar con el servidor real).
* Consumo **medido** de FFmpeg: 1–1,5 % de un núcleo y 17 MB de RAM; no usa la placa de video.
* `-rw_timeout 10000000`: si la red se congela sin cortar la conexión, FFmpeg se da cuenta a los
  10 s y el .bat lo relanza (sin esto puede quedar colgado).
* Errores típicos: `401 Unauthorized` = contraseña de emisión mal; `403 Forbidden` = el montaje
  sigue ocupado por la conexión anterior (se libera solo en 10 s); `Could not find audio only device`
  = el nombre del dispositivo no coincide (ver la lista con `-list_devices`).

### 2.3 Alternativa: BUTT

BUTT (gratuito, <https://danielnoethen.de/butt/>) es una ventana con un botón «Play»:
*Settings → Main → Server → Add*: tipo Icecast, dirección `radio.lareddeportivatv.com`, puerto
8000, montaje `vivo`, usuario `source`, contraseña de emisión; *Audio → Device*: «CABLE Output»;
códec MP3 96 kbps. Tiene reconexión automática. Útil si se prefiere no usar la consola.

## 3. Panel → Radio en vivo

1. **Servidor de audio** (una vez): dirección del audio `https://radio.lareddeportivatv.com/vivo`,
   estado `https://radio.lareddeportivatv.com/status-json.xsl`, montaje `/vivo`, calidad 96.
2. Cada partido: elegir campeonato → categoría → jornada → partido (los de siempre; los escudos
   se cargan una sola vez por equipo y se reutilizan) y tocar **Prender la radio**.
3. Arrancar `radio.bat` en la PC de vMix. En 10–60 s el panel pasa a **Al aire** y la portada
   muestra «Ver en vivo» / «Escuchar en vivo».
4. Durante el partido: marcador (+/−), período y reloj. Un gol cargado se ve en la web recién
   pasado el **atraso del marcador** (Servidor de audio → «Atraso del marcador», 10 s por defecto),
   para que nadie lo vea antes de escucharlo.
5. Al terminar: **Apagar la radio** en el panel (los oyentes ven «La transmisión terminó» enseguida)
   y después cerrar `radio.bat`. Si solo se cierra `radio.bat`, la web lo toma como un corte y los
   reproductores siguen intentando 60 s antes de mostrar «terminó».

### Qué pasa si algo se corta

| Corte | Qué ve el oyente |
|---|---|
| FFmpeg se cierra o se cae la conexión de la PC de vMix | «Reconectando…» y vuelve a sonar **solo** (medido: ~8 s si FFmpeg vuelve enseguida) |
| El servidor de radio se reinicia | «Reconectando…»; vuelve solo (medido: ~13 s después de que vuelve) |
| Corte de más de 60 s | «La transmisión terminó»; tocando ▶ vuelve a intentar |
| El oyente pierde Internet | «Sin conexión»; vuelve solo al recuperarla |
| Se apaga la radio en el panel | «La transmisión terminó» enseguida |
| La radio falla con el video en vivo | El video sigue igual; solo desaparece «Escuchar» |

## 4. Base de datos (M8)

`supabase/migrations/20261212000100_radio.sql` crea `radio`, `escudos`, `radio_patrocinadores`,
`radio_sesiones`, `radio_muestras`, las claves (solo huellas) y el sondeo por minuto (pg_cron +
pg_net) para las estadísticas. Se aplica primero en PRUEBAS y, con tu autorización, en producción
(con respaldo previo, como M7).

## 5. Pruebas en la PC (sin vMix)

```bash
node pruebas/entorno/radio/icecast-simulado.mjs --generador   # Icecast falso con audio sintético
node pruebas/entorno/servidor-local.mjs                       # la web local
node pruebas/entorno/radio/probar-radio.mjs                   # Edge, computadora y celular
MOTOR=webkit node pruebas/entorno/radio/probar-radio.mjs      # WebKit (sin audio real en Windows)
```

El simulador acepta también una fuente real (FFmpeg o BUTT) en `http://127.0.0.1:8150/vivo`
con usuario `source` y contraseña `fuente-local`, para probar la PC de vMix contra la web local.

Pruebas con **FFmpeg real** (levantan su propio simulador en el puerto 8151; resultados y muestras de
audio en `%LOCALAPPDATA%\RedDeportivaTV-dev\radio-pruebas`):

```bash
node pruebas/entorno/radio/medir-ffmpeg.mjs calidad     # 64/96/128 kbps, CPU, RAM, formato
node pruebas/entorno/radio/medir-ffmpeg.mjs latencia    # atraso real hasta Edge
node pruebas/entorno/radio/medir-ffmpeg.mjs fallas      # cortes y vuelta sola del reproductor
node pruebas/entorno/radio/medir-ffmpeg.mjs larga --minutos 60
SERVIDOR=icecast node pruebas/entorno/radio/medir-ffmpeg.mjs calidad   # Icecast real local (lo arranca y apaga solo)
SERVIDOR=icecast node pruebas/entorno/radio/medir-ffmpeg.mjs carga --oyentes 150
```

`calidad` necesita `relato.wav` en esa carpeta: una voz generada con la síntesis de voz de Windows
(`System.Speech`, sin descargas).

Otras pruebas: `radio/probar-panel-radio.mjs` (panel, claves y API), `radio/revisar-solapes.mjs`
(el minirreproductor no tapa nada en 320–1366 px) y `supabase/verificaciones/05_comprobar_radio.sql`
(permisos y reglas de la base).

## 6. Prueba en un iPhone real (red de la casa)

La PC y el iPhone tienen que estar en el **mismo Wi-Fi**. Dirección de esta PC hoy: `192.168.100.131`
(puede cambiar; `ipconfig` la muestra).

1. En la PC, en `pruebas/entorno`, en dos ventanas:
   ```powershell
   $env:RDTV_RED = "1"; node servidor-local.mjs
   ```
   ```powershell
   node radio/icecast-simulado.mjs --generador --red
   ```
   **O con Icecast real** (recomendado): `node radio/icecast-local.mjs --red --puerto 8010` y FFmpeg
   enviando a `icecast://source:<clave de la carpeta privada>@127.0.0.1:8010/vivo`; en el paso 2 usar
   el puerto **8010** en lugar de 8150.
   La primera vez **Windows Firewall pregunta** si Node.js (y, con Icecast real, Icecast) puede usar la
   red: permitir solo en **redes privadas**.
2. Panel local (`http://localhost:8140/admin/#/radio`) → Servidor de audio: dirección
   `http://192.168.100.131:8150/vivo`, estado `http://192.168.100.131:8150/status-json.xsl` →
   Guardar → elegir un partido → **Prender la radio**. (Las direcciones `http://192.168…` solo se
   aceptan para pruebas; la web publicada exige https.)
3. En el iPhone, Safari: `http://192.168.100.131:8140/` → «Escuchar en vivo».
4. Revisar: suena; navegar entre secciones sin que se corte; ▶/❚❚ desde la barra; bloquear la
   pantalla (¿sigue sonando? ¿aparecen el partido y los controles en la pantalla de bloqueo?);
   desbloquear después de 1–2 min (¿sigue o se recupera solo?); abrir otra app y volver; llamada o
   alarma; volumen con los botones del teléfono; «Ver con video» pausa la radio.
5. Al terminar: **Apagar la radio** en el panel y cerrar las dos ventanas.

Diferencias con la web publicada: va por `http` (no `https`) y el audio es el sintético del
simulador. Algunas funciones de Safari (la pantalla de bloqueo, por ejemplo) pueden comportarse
distinto sin https; si algo falla solo ahí, hay que repetirlo con la versión publicada.

## Qué falta probar (no se afirma que funcione hasta probarlo)

* vMix real → VB-Cable / «vMix Audio» → FFmpeg → Icecast real.
* Icecast en el **servidor contratado** (Linux, con HTTPS por Caddy). En esta computadora ya se probó
  Icecast 2.5.0 real: calidad, latencia, cortes, 150 oyentes y 60 min (ver `RADIO_DIAGNOSTICO_FASE3.md`).
* Consumo real de CPU en la PC de vMix durante una transmisión con YouTube.
* iPhone real con el **servidor de radio real**: una pasada final. Ya aprobado en iPhone real: reproducción,
  navegación, pantalla bloqueada, segundo plano, pausa y reconexión (HTTP), y la pantalla de bloqueo con logo,
  partido y marcador **por HTTPS** (túnel aislado). Por HTTP Safari no muestra el logo: la web y el audio
  tienen que ir por HTTPS (resultados en `RADIO_PRUEBA_IPHONE.md`).
* Android real con datos móviles; Windows y macOS con Safari/Chrome/Edge reales.
* Audiencia real (cientos de oyentes) contra el servidor contratado.
