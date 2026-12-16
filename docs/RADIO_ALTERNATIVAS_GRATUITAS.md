# RedDeportiva Radio: alternativas de costo mensual cero (16/12/2026)

Investigación de solo lectura. **No se contrató ni se activó nada.** Fuentes: páginas oficiales de cada proveedor, consultadas hoy.
- Lo marcado **(sin verificar)** no figura en ninguna página oficial, o se contradice entre fuentes. Hay que comprobarlo en la práctica.
- Las cifras de oyentes son cálculos: 96 kbit/s por oyente, más un margen del 5 al 10 % por HTTPS y por la red.

## Resumen

| Opción | Costo | Oyentes estimados | Compatible con nuestro sistema | Riesgo principal | Veredicto |
|---|---|---|---|---|---|
| **Oracle Cloud Always Free** (máquina propia con Icecast + Caddy) | US$0 | AMD Micro: **≈ 400–450** (límite de 50 Mbit/s). Ampere A1: cientos o más, sin medir | **Total**: es el mismo diseño del VPS pago | Oracle puede **reclamar máquinas inactivas**, y la máquina Ampere a menudo no tiene lugar disponible | **Recomendada para empezar**, con un plan de respaldo |
| **Caster.fm**, plan gratuito (servidor Icecast administrado) | US$0 | **400** por contrato, a hasta **96 kbps** | Probable, pero hay que probarlo: FFmpeg, uso en nuestro propio reproductor y el estado | Puede cerrar la cuenta gratuita «por cualquier motivo»; el servidor se apaga solo sin emisión | **Buen respaldo**, cero mantenimiento |
| **Túnel permanente desde la notebook** | US$0 | **≈ 20–30**, y le quita subida a vMix | Sí | Compite con YouTube por la subida de la cancha; Cloudflare limita el audio por sus servidores | **No recomendado** |
| Google Cloud (e2-micro gratis) | US$0 la máquina | — | Sí | Solo regiones de EE. UU. y apenas 1 GB/mes de salida gratis **(sin verificar)**: con oyentes, **cobra** | No: riesgo de cargos |
| AWS / Azure | Créditos de prueba | — | Sí | Son **pruebas** temporales, no gratis para siempre | No |
| Zeno.fm | Pago desde 2025 | — | — | Terminó su plan gratuito en enero de 2025 (según fuentes independientes) | No |
| Hetzner, Contabo, OVH | Pagos | — | Sí | — | Solo si las gratis no alcanzan |

## 1. Oracle Cloud Always Free

**Qué da gratis para siempre** (documentación oficial de recursos Always Free):

| Recurso | Detalle |
|---|---|
| Máquinas AMD | Hasta **2** máquinas `VM.Standard.E2.1.Micro`, cada una con 1/8 de OCPU (puede usar más CPU por momentos), 1 GB de memoria y **«up to 50 Mbps»** de salida a Internet |
| Máquinas Ampere A1 (Arm) | **2 OCPU y 12 GB** en total, en una o dos máquinas. El ancho de banda «crece con los OCPU». Otras fuentes dicen ~1 Gbit/s por OCPU **(sin verificar)**, y hay usuarios que informan bastante menos en la práctica |
| Transferencia de salida | **10 TB por mes** |
| Disco | 200 GB en total |
| Condición | Todo esto vale **solo en la región elegida al registrarse** («home region»), que después no se puede cambiar |

**Disponibilidad desde Paraguay:**
- No hay región en Paraguay. Las más cercanas son **São Paulo** y **Vinhedo** (Brasil) y **Santiago** (Chile). Lo razonable es São Paulo: buena conexión con Paraguay y con los operadores de la zona.
- Para registrarse hace falta **teléfono y tarjeta de crédito**. Oracle dice que la tarjeta **no se cobra salvo que pases la cuenta a paga**.
- No se pudo confirmar en la web oficial si acepta tarjetas emitidas en Paraguay: la página de preguntas frecuentes no se pudo leer. **(sin verificar)**. Se sabe recién al registrarse.

**Compatibilidad: total.**
- Es una máquina Linux propia: Icecast + Caddy con HTTPS, igual que `RADIO_INSTALACION.md` § 1.
- La web, el reproductor, el aviso de «al aire» (`status-json.xsl`) y Broadcast Studio funcionan **sin ningún cambio**.

**Oyentes simultáneos:**
- **AMD Micro:** 50 Mbit/s ÷ 96 kbit/s ≈ 520 en teoría; **≈ 400–450** contando HTTPS y margen.
  - Ojo: 1/8 de OCPU es muy poco para cifrar HTTPS a cientos de oyentes. En esta PC, 150 oyentes usaron el 17 % de un núcleo moderno. **No está medido en la Micro**: podría llegar al límite de CPU antes que al de red. Hace falta una prueba de carga.
- **Ampere A1, 2 OCPU:** muy por encima, probablemente más de mil, pero **sin medir**.
  - Problema conocido: es frecuente el error «out of host capacity». Oracle reconoce que es una falta temporal de máquinas gratuitas en la región. Puede tardar días en conseguirse.

**Transferencia:** 10 TB/mes alcanzan de sobra.
- Unas 230.000 horas-oyente por mes.
- Ejemplo: 100 oyentes × 12 partidos de 2 h son unos 105 GB/mes.
- La documentación no dice qué pasa si se superan los 10 TB en una cuenta gratuita.

**HTTPS permanente: sí.**
- Dirección `radio.lareddeportivatv.com`, con un registro DNS en Cloudflare **solo DNS** (sin el proxy naranja) apuntando a la IP fija gratuita de Oracle.
- Caddy saca y renueva el certificado solo.
- El audio no pasa por Cloudflare, así que no choca con sus reglas.

**Inactividad — el punto débil:**
- Texto oficial: Oracle **puede reclamar** una máquina Always Free si durante **7 días**, **todas** estas condiciones son ciertas:
  - el CPU (percentil 95) queda bajo el 20 %;
  - la red queda bajo el 20 %;
  - en las Ampere, la memoria queda bajo el 20 %.
- Una radio que transmite 2 o 3 veces por semana y el resto del tiempo descansa **cumple justo esa definición**. El riesgo es real.
- Se pierde la máquina, no se cobra nada. Rearmarla con un guion tarda unos 15–30 minutos, pero si pasa el día del partido, ese partido no tiene radio.
- **Mitigaciones posibles:**
  - **Guion de reinstalación + copia de la configuración:** así se rearma en minutos. Sin costo.
  - **Revisar la máquina el día antes de cada partido**, o con un aviso automático. Sin costo.
  - **No** recomiendo generar uso artificial para engañar al detector: va contra el espíritu de las condiciones y Oracle lo puede considerar abuso.
  - Pasar la cuenta a **Pay As You Go** (pago por uso). Lo gratuito sigue gratis («only charge you for resource usage above the Always Free limits»), y según usuarios esas cuentas no sufren la reclamación por inactividad **(sin verificar: la documentación no lo dice)**.
    - Contra: deja de existir el tope que impide cobrar. Un error, como crear algo que no es gratis o superar los 10 TB, **sí se cobra**.
    - Se pueden poner alertas de presupuesto, pero son avisos, no un corte automático.
    - **Requiere tu autorización.**

**Riesgo de cargos inesperados:**
- **Cuenta gratuita sin pasar a paga: nulo** según Oracle; la tarjeta solo se usa para verificar identidad.
- Con Pay As You Go: bajo, pero existe.

**Independencia de tu PC principal: total.**
- Notebook → Internet → Oracle → oyentes.
- La administración se hace desde el navegador (consola de Oracle) o por SSH desde cualquier equipo.

**Estabilidad en un partido:**
- Es un centro de datos con conexión de verdad: buena estabilidad mientras la máquina exista.
- Lo crítico sigue siendo la subida de la cancha, que es igual en cualquier opción.
- La Micro tiene la duda de CPU: **hay que medirla con una prueba de carga** antes de un partido grande.

## 2. Caster.fm, plan gratuito

**Qué ofrece** (sus páginas y condiciones):
- Lo presenta como plan gratuito **permanente**, con Icecast 2.5.
- **400 oyentes**.
- **Hasta 96 kbps**: justo nuestra calidad recomendada.
- HTTPS.
- Publicidad **solo en la página de la radio** que arman ellos. Sus condiciones dicen que **no insertan publicidad en el audio**.

**Pero:**
- Sus condiciones permiten terminar el uso gratuito **«por cualquier motivo o sin motivo»**.
- El servidor gratuito tiene **apagado por inactividad**: solo la versión paga lo deja encendido sin emisión. No dicen cuánto tarda en apagarse.
- No encontré en sus páginas:
  - que se pueda usar el enlace directo del audio en **nuestro propio reproductor**: el enlace directo figura entre las ventajas del plan pago;
  - que acepte **FFmpeg** como emisor (nombran BUTT, Mixxx, SAM, etc.);
  - que exponga el estado de Icecast (`status-json.xsl`), que es lo que usa nuestra web para decidir «al aire».

  **Todo eso hay que probarlo.**
- No indican dónde están sus servidores.
- Su público son «sitios personales y pequeños negocios». Los derechos de transmisión deportiva quedan por cuenta nuestra.

**Compatibilidad:** si los puntos de arriba dan bien, Broadcast Studio solo cambia la dirección del servidor y la web, la dirección del audio y del estado. Si el estado no está disponible, haría falta un cambio chico en la web.

**Uso recomendado:** plan B, o respaldo si Oracle reclama la máquina. Probarlo cuesta una cuenta gratuita y media hora.

## 3. Túnel permanente desde la notebook (Icecast en la notebook + Cloudflare Tunnel)

**No lo recomiendo**, por dos motivos.

1. **La subida de la cancha:**
   - Con un túnel, **cada oyente** baja el audio desde la notebook. Son 96 kbit/s por oyente que salen de la conexión de la cancha.
   - Con 10 Mbit/s de subida, YouTube ya usa la mayor parte. 20 oyentes de radio son unos 2 Mbit/s más, y eso **puede cortar o degradar el video de vMix**.
   - Con un servidor externo, la cancha sube la radio **una sola vez** (96 kbit/s), sin importar cuántos escuchen.
2. **Las condiciones de Cloudflare:**
   - Su documentación dice que el tráfico de un túnel con dirección pública pasa por su red y está sujeto a sus condiciones. En los planes gratuitos, esas condiciones exigen sus servicios pagos para video y «un porcentaje desproporcionado» de **archivos de audio** u otros archivos grandes.
   - Un flujo de audio continuo es al menos una zona gris. Si lo consideran desproporcionado, pueden limitar o desactivar el servicio **en el dominio** y afectar a la web entera.

Además, la notebook tendría que estar encendida y conectada para que la radio exista: es otra pieza que puede fallar en plena transmisión.

El túnel temporal que usamos para la prueba del iPhone estuvo bien para eso, pero **no sirve como solución permanente**.

## 4. Otras gratuitas descartadas

- **Google Cloud:** la máquina e2-micro es gratis, pero solo en regiones de EE. UU. La salida a Internet gratis es muy chica (1 GB/mes según la información conocida, **sin verificar** hoy): con oyentes **se cobra por GB**. Riesgo de cargos.
- **AWS y Azure:** hoy ofrecen créditos o pruebas por tiempo limitado, no una máquina gratis para siempre.
- **Zeno.fm:** según fuentes independientes, terminó su plan gratuito en enero de 2025. Su página actual muestra prueba de 7 días y planes pagos.
- **Oracle con su balanceador gratuito:** el balanceador Always Free tiene 10 Mbit/s fijos. No ayuda.

## 5. Un límite que vale para todas las opciones: Cloudflare en la web

No depende del servidor de audio:
- La web consulta el estado de la radio (`/api/en-vivo`) y eso cuenta en el plan gratuito de Cloudflare.
- Con el diseño actual alcanza para **≈ 280 oyentes simultáneos** en un partido de 2,5 h. Si se supera, se cae la parte dinámica de todo el sitio hasta las 21:00.
- **Solución sin costo**, ya prevista en `RADIO_COSTOS.md`: que el servidor de radio publique un `estado.json` y el reproductor lo lea de ahí.
  - Es un desarrollo chico que conviene hacer si elegimos Oracle.
  - Con Caster.fm no se puede: no controlamos ese servidor.

## Recomendación

1. **Oracle Cloud Always Free, región São Paulo, sin pasar a paga.**
   - Primero intentar una máquina **Ampere A1** (más capacidad). Si no hay lugar, usar la **AMD Micro**.
   - Instalación igual que el VPS pago, con un guion para rearmarla rápido.
   - **Prueba de carga** antes de anunciar la radio.
   - **Revisión el día anterior a cada partido.**
2. **Caster.fm gratuito como respaldo**, previa prueba de compatibilidad.
3. **Antes de pasar de ~250 oyentes:** el cambio del `estado.json`, o el plan de Cloudflare de US$5.
4. Si en las primeras semanas Oracle reclama la máquina o la Micro no aguanta la carga, recién ahí evaluar el VPS pago o pasar Oracle a pago por uso.

**Lo que tenés que hacer vos (no lo puedo hacer yo):**
- Crear la cuenta de Oracle: pide tu tarjeta y teléfono, y la tarjeta no se cobra en la cuenta gratuita.
- Elegir **São Paulo** como región principal: no se puede cambiar después.

Después, con tu autorización y acceso, yo armo la máquina, Icecast y HTTPS, y hago las pruebas.
