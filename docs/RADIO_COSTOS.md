# RedDeportiva Radio — costos y capacidad

**Nada de esto está contratado.** Precios aproximados (diciembre 2026) que hay que confirmar en
cada proveedor antes de decidir. Ninguna contratación se hace sin tu autorización.

## Consumo por oyente

| Calidad | Por oyente | Por oyente y hora |
|---|---|---|
| 64 kbps | 64 kbit/s | ≈ 29 MB |
| **96 kbps (recomendada)** | 96 kbit/s | **≈ 43 MB** |
| 128 kbps | 128 kbit/s | ≈ 58 MB |

(El video de YouTube en 480p gasta ≈ 500–700 MB por hora: la radio es ~12–15 veces más liviana.)

## Ancho de banda simultáneo y transferencia mensual (96 kbps)

Escenario mensual realista: **12 transmisiones × 2,5 h** (≈ 3 partidos por semana).
Se supone que todos los oyentes escuchan el partido entero (cálculo pesimista).

| Oyentes simultáneos | Salida del servidor | Por partido (2,5 h) | Por mes (12 partidos) |
|---|---|---|---|
| 50 | 4,8 Mbit/s | 5,4 GB | ≈ 65 GB |
| 100 | 9,6 Mbit/s | 10,8 GB | ≈ 130 GB |
| 500 | 48 Mbit/s | 54 GB | ≈ 650 GB |
| 1 000 | 96 Mbit/s | 108 GB | ≈ 1,3 TB |
| 5 000 | 480 Mbit/s | 540 GB | ≈ 6,5 TB |

## Opciones de servidor (Icecast)

| Opción | Costo aprox. | Transferencia incluida | Alcanza para | Comentario |
|---|---|---|---|---|
| Oracle Cloud «Always Free» (ARM) | 0 | ≈ 10 TB/mes | hasta ~1 000 (y 5 000 en picos cortos) | Gratis, pero pide tarjeta, la disponibilidad varía y puede reclamar máquinas inactivas. Bueno para empezar/probar. |
| **Hetzner Cloud CX22 (Alemania/Finlandia)** | **≈ €4–5/mes** | 20 TB/mes | 50 → 5 000 | **Recomendado**: barato, estable, cobro mensual sin permanencia. La distancia a Paraguay agrega latencia (no importa para radio con búfer). En sus centros de EE. UU. incluye mucha menos transferencia. |
| Contabo VPS S | ≈ €5–6/mes | 32 TB (puerto 200 Mbit/s) | hasta ~2 000 | El puerto limita a ~2 000 oyentes a 96 kbps. |
| Hosting de radio «shoutcast/icecast» administrado | $5–30/mes | según plan (suelen limitar oyentes) | 50–500 | Sin administrar servidor, pero limitado y con marca del proveedor. |
| La PC de vMix como servidor | 0 | depende de la subida del local | ~20–30 | **No recomendado**: con 10 Mbit/s de subida no llega a 100 oyentes y compite con YouTube. |

Para **5 000 simultáneos** (480 Mbit/s): un solo VPS chico queda al límite de su puerto. Opciones:
dos servidores Icecast (uno como *relay* del otro, ≈ €10/mes) o pasar a HLS servido por una CDN
(p. ej. segmentos en Cloudflare R2, sin cargo de salida; requiere desarrollo adicional).

## Costos del lado de la web (Cloudflare y Supabase)

* El audio **no pasa** por Cloudflare: no consume su ancho de banda.
* Cada oyente consulta `/api/en-vivo` cada 15 s con la pantalla prendida y cada 60 s con la pantalla
  bloqueada o la app en segundo plano: ≈ 60–240 consultas por oyente y hora.
* El plan gratuito de Cloudflare permite 100 000 consultas a funciones por día (compartidas con
  el resto del sitio). Alcanza para ≈ 150–300 oyentes simultáneos en un partido de 2,5 h.
  Por encima, **Workers Paid: US$5/mes** (10 millones de consultas). Alternativa sin costo:
  subir los intervalos de consulta cuando hay muchos oyentes.
* Supabase: una consulta por minuto (pg_cron) mientras la radio está prendida; insignificante en el
  plan gratuito.

## Resumen recomendado

| Etapa | Oyentes esperados | Infraestructura | Costo mensual |
|---|---|---|---|
| Inicio | 50–100 | Hetzner CX22 (u Oracle gratis) + Cloudflare gratis | €0–5 |
| Crecimiento | 100–500 | Hetzner CX22 + Workers Paid si se pasa el límite | €5 + US$0–5 |
| Grande | 1 000 | Hetzner CX22 (o CX32) + Workers Paid | ≈ €5–8 + US$5 |
| Muy grande | 5 000 | 2 × Hetzner (relay) o HLS + CDN | ≈ €10–15 + US$5 |
