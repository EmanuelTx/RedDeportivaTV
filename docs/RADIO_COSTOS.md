# RedDeportiva Radio — costos y capacidad (revisado el 12/12/2026)

**Nada de esto está contratado** y nada se contrata sin tu autorización. Los precios salen de las
páginas oficiales consultadas el 12/12/2026 (se indica cuando no se pudo confirmar algo). Cambian
seguido: hay que volver a mirarlos el día de contratar. Salvo que se diga otra cosa, **sin IVA**.

## 1. Lo que gasta cada oyente (MEDIDO con FFmpeg real)

Prueba local del 12/12 (`pruebas/entorno/radio/medir-ffmpeg.mjs calidad`): FFmpeg 9.0.2 codificando
voz + ruido de tribuna en MP3, recibido por un oyente durante 30 s.

| Calidad | Recibido por el oyente | Por oyente y hora | Formato | Uso |
|---|---|---|---|---|
| 64 kbps | 64,0 kbit/s | ≈ 29 MB | MP3 mono 44,1 kHz | Voz clara; para datos muy caros o señal mala |
| **96 kbps (recomendada)** | 96,0 kbit/s | **≈ 43 MB** | MP3 estéreo 44,1 kHz | Relato + ambiente con buena calidad |
| 128 kbps | 128,0 kbit/s | ≈ 58 MB | MP3 estéreo 44,1 kHz | Calidad alta; la diferencia en un celular es chica |

A eso se suma ≈ 3–5 % de cabeceras TCP/IP. El video de YouTube en 480p gasta ≈ 500–700 MB por hora:
la radio es ~12–15 veces más liviana. Las muestras para escucharlas están en
`%LOCALAPPDATA%\RedDeportivaTV-dev\radio-pruebas\muestra-{64,96,128}kbps.mp3` (la voz es la síntesis
de Windows, solo para comparar calidades).

## 2. Lo que importa de verdad: el **puerto** del servidor, no los TB

Los TB incluidos no dicen cuántos oyentes entran **a la vez**. Lo que limita es la velocidad de salida
(puerto) del servidor:

| Oyentes simultáneos | Salida necesaria a 64 kbps | a **96 kbps** | a 128 kbps |
|---|---|---|---|
| 50 | 3,4 Mbit/s | 5 Mbit/s | 6,7 Mbit/s |
| 100 | 6,7 Mbit/s | 10 Mbit/s | 13 Mbit/s |
| 500 | 34 Mbit/s | 50 Mbit/s | 67 Mbit/s |
| 1 000 | 67 Mbit/s | 101 Mbit/s | 134 Mbit/s |
| 5 000 | 336 Mbit/s | **504 Mbit/s** | 672 Mbit/s |

**5 000 oyentes a 96 kbps necesitan ≈ 500 Mbit/s sostenidos.** Un VPS con puerto de 200 Mbit/s no
llega aunque tenga «32 TB» o «tráfico ilimitado». Además:

* **Icecast**: viene limitado a 100 oyentes (`<clients>100</clients>`); hay que subirlo (p. ej. 6000)
  y subir el límite de archivos abiertos del sistema (`LimitNOFILE=16384` en el servicio). Cada oyente
  ocupa muy poca memoria (comparte la cola de audio); 5 000 oyentes caben en 1–2 GB de RAM.
* **CPU**: servir 500 Mbit/s con HTTPS (Caddy delante de Icecast) es trabajo real de cifrado. Con
  2 vCPU modernos debería alcanzar, pero **no está medido**: antes de un evento de miles de oyentes hay
  que hacer una prueba de carga en el VPS real.
* **Codificador** (la PC de vMix): FFmpeg usó **1–1,5 % de un núcleo y 17 MB de RAM** (medido) y sube
  solo 96 kbit/s, una sola vez, sin importar cuántos oyentes haya.

## 3. Servidores posibles (datos oficiales del 12/12/2026)

| Opción | Precio | Puerto / transferencia | Oyentes a 96 kbps | Situación |
|---|---|---|---|---|
| Hetzner Cloud **CX23** (2 vCPU, 4 GB) | €5,99/mes (IPv4 incluida) | 20 TB/mes en la UE; puerto compartido, no garantizado | Por transferencia: 20 TB ≈ 465 000 horas-oyente | **Sin stock**: toda la línea Cost-Optimized (CX23, CX33, CAX11…) y la Regular Performance (CPX) figuraban «no disponible» el 12/12. El CX22 ya no existe. |
| OVHcloud **VPS-1** (2 vCore, 4 GB) | «desde» US$4,54/mes | **500 Mbit/s**, tráfico ilimitado | ≈ 4 900 | No se pudo confirmar en la página la lista de ubicaciones ni el IVA. |
| OVHcloud **VPS-2** (4 vCore, 8 GB) | «desde» US$8,50/mes | **1 Gbit/s**, tráfico ilimitado | ≈ 9 800 | La opción más barata que cubre 5 000 con margen. |
| Contabo **Cloud VPS 4** (4 vCPU, 8 GB) | €5,76/mes, precio a **24 meses** | **200 Mbit/s**, «Unlimited Traffic*» (letra chica no leída) | ≈ 1 900 | Sin región en Sudamérica. |
| Contabo **Cloud VPS 8** | €12,70/mes (24 meses) | 600 Mbit/s | ≈ 5 700 | Caro para lo que da. |
| Oracle Cloud **Always Free** (AMD micro) | 0 | **50 Mbit/s** por Internet; 10 TB/mes | ≈ 470 | Oracle **recupera las máquinas «inactivas»** (CPU, red y memoria bajo 20 % durante 7 días): una radio que transmite 2–3 veces por semana cae justo en esa regla. Sirve para pruebas, **no para producción**. A1 (ARM): el ancho de banda crece con los OCPU, sin cifra publicada. |
| La PC de vMix como servidor | 0 | la subida del local | ~20–30 | **No**: compite con YouTube y con 10 Mbit/s de subida no llega a 100. |

Distancia: todos los baratos están en Europa o EE. UU. Desde Paraguay eso agrega ≈ 150–250 ms de ida y
vuelta, que **no se nota** en una radio (el reproductor ya guarda unos segundos de audio).

## 4. Cloudflare y Supabase (lado de la web)

**El audio nunca pasa por Cloudflare**: va directo del Icecast (por HTTPS) al oyente. Lo que sí pasa
por Cloudflare es la consulta del estado (`/api/en-vivo`: marcador, reloj, si estamos al aire).

Desde esta revisión, las consultas se redujeron:

| Situación del oyente | Antes | Ahora |
|---|---|---|
| Escuchando con la pantalla a la vista | cada 15 s (240/h) | cada **20 s** (180/h) |
| Pantalla bloqueada o en otra app | cada 60 s | cada **60 s** (60/h) |
| Pausado | cada 60 s | cada 60 s (para avisar si terminó) |
| Reproductor cerrado | cada 60 s | **ninguna** consulta |
| Portada abierta además del reproductor | dos consultas | **una**: la portada reusa la del reproductor |

Un oyente típico (la mayor parte del partido con el teléfono bloqueado) hace **≈ 100 consultas por hora**.

* **Caché compartida**: Cloudflare guarda la respuesta 8 s en cada centro de datos, así que Supabase e
  Icecast reciben **como mucho una consulta cada 8 s** por centro de datos, haya 10 o 5 000 oyentes.
* **Pero cada consulta igual cuenta** para el límite gratuito de Cloudflare (lo dice su documentación:
  una Function cuenta aunque responda desde caché). Plan gratuito: **100 000 consultas por día**
  (se reinicia a las 21:00 de Paraguay), **compartidas con todo el sitio**.
* **Si se pasa el límite, Cloudflare devuelve error 1027 en TODAS las páginas dinámicas del sitio**
  hasta que se reinicia el contador. No es solo la radio: hay que evitarlo.
* Reservando ~30 000 consultas diarias para el resto del sitio, un partido de 2,5 h aguanta
  **≈ 280 oyentes simultáneos gratis**. Por encima: **Workers Paid, US$5/mes** (10 millones de
  consultas incluidas, US$0,30 cada millón extra). Contratarlo **antes** de un partido grande.
* **Supabase**: una consulta por minuto mientras la radio está prendida y, como mucho, una cada 8 s
  por centro de datos de Cloudflare: menos de 1 MB por hora. Insignificante. (Ojo, aparte de la radio:
  la organización de Supabase avisó que el ciclo anterior se pasó de «Cached Egress»; si sigue pasada,
  restringe los proyectos desde el 31/12/2026. Hoy el ciclo actual va en 0,03 de 5 GB.)
* **Alternativa sin costo para muchos oyentes** (no implementada; desarrollo chico): que el VPS de la
  radio publique el estado como un archivo `estado.json` cada pocos segundos y el reproductor lo lea de
  ahí. Así la cantidad de oyentes no toca el límite de Cloudflare.

## 5. Costo mensual según horas de transmisión y oyentes (96 kbps)

Transferencia del servidor de radio por mes (oyentes promedio × horas × 43 MB, + 5 %):

| Oyentes promedio | 20 h/mes | 40 h/mes | 80 h/mes | 120 h/mes |
|---|---|---|---|---|
| 50 | 45 GB | 90 GB | 180 GB | 270 GB |
| 100 | 90 GB | 180 GB | 360 GB | 540 GB |
| 500 | 450 GB | 900 GB | 1,8 TB | 2,7 TB |
| 1 000 | 900 GB | 1,8 TB | 3,6 TB | 5,4 TB |
| 5 000 | 4,5 TB | 9 TB | 18 TB | **27 TB** (pasa los 20 TB de Hetzner) |

Consultas a Cloudflare por mes (≈ 100 por oyente y hora) y su costo:

| Oyentes | 20 h | 40 h | 80 h | 120 h |
|---|---|---|---|---|
| hasta ~280 | gratis | gratis | gratis | gratis |
| 500 | 1 M → US$5 | 2 M → US$5 | 4 M → US$5 | 6 M → US$5 |
| 1 000 | 2 M → US$5 | 4 M → US$5 | 8 M → US$5 | 12 M → US$5,60 |
| 5 000 | 10 M → US$5 | 20 M → US$8 | 40 M → US$14 | 60 M → US$20 |

(Con 500+ oyentes el plan pago se necesita por el **pico diario**, aunque el total del mes sea bajo.)

**Total mensual estimado** (servidor + Cloudflare), con lo que hoy se puede contratar:

| Oyentes simultáneos | Servidor sugerido | 20 h | 40 h | 80 h | 120 h |
|---|---|---|---|---|---|
| 50–280 | OVH VPS-1 (o Hetzner CX23 cuando vuelva el stock) | ≈ US$5 | ≈ US$5 | ≈ US$5 | ≈ US$5 |
| 500 | OVH VPS-1 | ≈ US$10 | ≈ US$10 | ≈ US$10 | ≈ US$10 |
| 1 000 | OVH VPS-1 | ≈ US$10 | ≈ US$10 | ≈ US$10 | ≈ US$10 |
| 5 000 | OVH VPS-2 (1 Gbit/s) | ≈ US$14 | ≈ US$17 | ≈ US$23 | ≈ US$29 |

Más IVA según el proveedor. Si se hace el `estado.json` en el VPS, se quita la parte de Cloudflare.

## 6. Recomendación

1. **Empezar** con un VPS de **puerto ≥ 500 Mbit/s y tráfico ilimitado** (hoy: OVH VPS-1), o Hetzner
   CX23 si vuelve a haber stock y el público esperado es de cientos. Confirmar ubicación, IVA y forma
   de pago en la página del proveedor antes de contratar.
2. Hasta ~280 oyentes simultáneos, Cloudflare gratis alcanza. Para un partido grande, activar
   **Workers Paid (US$5)** antes, o encargar el `estado.json` en el VPS.
3. Para miles de oyentes: VPS de 1 Gbit/s y **una prueba de carga real** antes del evento.
4. No usar Oracle Always Free para producción (recupera máquinas poco usadas).
