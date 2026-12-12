# RedDeportiva Radio — instalación y puesta en marcha

Estado: **desarrollado y probado con audio SIMULADO**. Falta probar con vMix real, con un
servidor Icecast real y en celulares reales (ver «Qué falta probar» al final).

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
  <clients>1200</clients>          <!-- máximo de oyentes + margen -->
  <sources>2</sources>
  <queue-size>524288</queue-size>
  <source-timeout>10</source-timeout>
  <burst-on-connect>1</burst-on-connect>
  <burst-size>65535</burst-size>   <!-- arranque rápido del audio (~5 s a 96 kbps) -->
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
  <max-listeners>1000</max-listeners>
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

`C:\RDTV\radio.bat` (se reconecta solo si se cae la conexión; prioridad baja para no quitarle
procesador a vMix):

```bat
@echo off
title RedDeportiva Radio (cerrar esta ventana para dejar de emitir)
set DISPOSITIVO=CABLE Output (VB-Audio Virtual Cable)
set DESTINO=icecast://source:CONTRASEÑA-DE-EMISION@radio.lareddeportivatv.com:8000/vivo
:otra_vez
start "" /b /belownormal /wait C:\RDTV\ffmpeg\bin\ffmpeg.exe -hide_banner -loglevel warning ^
  -f dshow -audio_buffer_size 50 -i audio="%DISPOSITIVO%" ^
  -ac 2 -ar 44100 -c:a libmp3lame -b:a 96k -minrate 96k -maxrate 96k -bufsize 192k ^
  -content_type audio/mpeg -ice_name "RedDeportiva Radio" -f mp3 "%DESTINO%"
echo Se corto la emision. Reintentando en 5 segundos...
timeout /t 5 /nobreak >nul
goto otra_vez
```

* Calidad: `-b:a 64k` / `96k` / `128k` (y elegir la misma en el panel). 96 kbps es el equilibrio
  recomendado (voz clara + ambiente, ≈43 MB por hora por oyente).
* Para enviar cifrado por el puerto 443 de Caddy: `icecast://…@radio.lareddeportivatv.com:443/vivo`
  con la opción `-tls 1` (a verificar con el servidor real).
* Consumo medido de LAME a 96 kbps: del orden de 1–2 % de un núcleo; no usa la placa de video.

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
4. Durante el partido: marcador (+/−), período y reloj.
5. Al terminar: cerrar `radio.bat` (la web pasa sola a «terminó») y **Apagar la radio**.

## 4. Base de datos (M8)

`supabase/migrations/20261212000100_radio.sql` crea `radio`, `escudos`, `radio_patrocinadores`,
`radio_sesiones`, `radio_muestras`, las claves (solo huellas) y el sondeo por minuto (pg_cron +
pg_net) para las estadísticas. Se aplica primero en PRUEBAS y, con tu autorización, en producción
(con respaldo previo, como M7).

## 5. Pruebas simuladas (sin vMix)

```bash
node pruebas/entorno/radio/icecast-simulado.mjs --generador   # Icecast falso con audio sintético
node pruebas/entorno/servidor-local.mjs                       # la web local
node pruebas/entorno/radio/probar-radio.mjs                   # Edge, computadora y celular
MOTOR=webkit node pruebas/entorno/radio/probar-radio.mjs      # WebKit (sin audio real en Windows)
```

El simulador acepta también una fuente real (FFmpeg o BUTT) en `http://127.0.0.1:8150/vivo`
con usuario `source` y contraseña `fuente-local`, para probar la PC de vMix contra la web local.

## Qué falta probar (no se afirma que funcione hasta probarlo)

* vMix real → VB-Cable / «vMix Audio» → FFmpeg → Icecast real.
* Consumo real de CPU en la PC de vMix durante una transmisión con YouTube.
* iPhone real: pantalla bloqueada, otras apps, controles de la pantalla de bloqueo.
* Android real con datos móviles; Windows y macOS con Safari/Chrome/Edge reales.
* Audiencia real (cientos de oyentes) contra el servidor contratado.
