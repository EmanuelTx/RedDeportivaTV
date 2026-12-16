# RedDeportiva Radio: diagnóstico para ponerla en funcionamiento (16/12/2026)

Diagnóstico **de solo lectura**. No se modificó la web, la base de datos ni ningún servidor.

**Fuentes:**
- rama `radio-en-vivo` del sitio;
- Broadcast Studio 1.11.0 (publicada en Pruebas);
- consultas públicas a lareddeportivatv.com;
- los informes `RADIO_*.md`.

## Resumen en una línea

**Todo el software está hecho y probado. Falta la infraestructura y la publicación:** un servidor de audio con HTTPS, la migración M8 en la base de producción, publicar la web con la radio y una prueba completa con vMix real.

| Pieza | Estado |
|---|---|
| Reproductor y página `/radio` | **Hecho**, en la rama `radio-en-vivo` (6 commits sobre producción, sin conflictos). **No publicado**: en producción `/radio` da 404 (comprobado hoy). |
| Panel de administración → Radio (dirección del audio, partido, claves) | **Hecho**, en la misma rama. |
| API `/api/radio/control` (la usa Broadcast Studio) | **Hecho**, en la misma rama. |
| Base de datos (migración M8) | **Solo en PRUEBAS** (verificación 79/79). **Falta aplicarla en producción.** |
| Servidor de audio (Icecast + HTTPS) | **No existe.** No hay VPS contratado y `radio.lareddeportivatv.com` no responde. |
| Emisión desde Broadcast Studio | **Hecho** desde la 1.9 y presente en la 1.11.0: FFmpeg, estados, marcador, reconexión y credenciales en Windows. El entorno «Producción» está vacío (sin servidor) y falta la prueba con vMix real. |

## 1. ¿El reproductor está integrado en la web oficial?

**En el código sí; en la web publicada no.**
- La rama `radio-en-vivo` agrega:
  - la página `/radio` y el reproductor `js/radio.js`;
  - el bloque «En vivo» de la portada (`js/en-vivo.js`);
  - la API y el panel.
- Sale directamente de la versión publicada (`cloudflare-prueba` bf1b91f), sin cambios de por medio: se puede publicar con un avance directo.

**Falta, en este orden:**
1. Contratar y configurar el servidor de audio (punto 2).
2. Aplicar la migración M8 en la base de **producción** (`supabase/migrations/20261212000100_radio.sql`) y correr la verificación 05. Toca la base de producción: **necesita tu autorización.**
3. Publicar la rama en `cloudflare-prueba`, con tu autorización.
4. En el panel de producción → Radio:
   - dirección del audio `https://radio.lareddeportivatv.com/vivo`;
   - estado `https://radio.lareddeportivatv.com/status-json.xsl`;
   - crear la clave para Broadcast Studio.
5. Agregar el acceso a la radio en el menú o la portada. Hoy la página existe, pero solo se llega por el bloque «En vivo» y la dirección `/radio`. Es un cambio de diseño chico, para decidir.

## 2. ¿Dirección HTTPS pública permanente?

**No.** Solo se probó con un **túnel temporal** de cloudflared hacia un servidor aislado de esta PC. Sirvió para aprobar la pantalla de bloqueo del iPhone, pero no es para el público.

Hace falta:
- **Un VPS** con puerto de al menos 500 Mbit/s y tráfico ilimitado. Recomendado: OVHcloud VPS-1, desde unos US$4,54/mes; ver `RADIO_COSTOS.md` § 3. **Es un gasto: lo contratás vos.** No lo puedo hacer yo.
- **Un registro DNS** `radio` en Cloudflare, apuntando al VPS (solo DNS, sin el proxy naranja: el audio no debe pasar por Cloudflare).
- **Icecast + Caddy** en el VPS. Caddy obtiene y renueva el certificado HTTPS solo. Los pasos están en `RADIO_INSTALACION.md` § 1:
  - `apt install icecast2 caddy`;
  - contraseñas propias;
  - límite de oyentes;
  - Caddyfile.

  Con acceso SSH lo puedo hacer yo, con tu autorización.

## 3. ¿Detecta sola cuándo está al aire?

**Sí, ya está hecho y probado.**
- «En vivo» se muestra **solo** si la radio está habilitada en el panel **y** Icecast confirma que recibe audio (`status-json.xsl`).
- Si Icecast no contesta en 2 s, cuenta como fuera del aire: nunca muestra un «en vivo» falso ni un reproductor roto.
- Al detenerla desde Broadcast Studio, la web pasa a «La transmisión terminó» enseguida.
- Probado con Icecast real: cortes, Icecast caído 12 s, FFmpeg cerrado y reconexión (`RADIO_DIAGNOSTICO_FASE3.md`).

## 4. ¿Android, iPhone y computadoras, con la pantalla bloqueada?

| Dispositivo | Estado |
|---|---|
| **iPhone (Safari)** | **Aprobado en un iPhone real**: reproducción, segundo plano, pantalla bloqueada, pausa y reconexión. Pantalla de bloqueo con logo, partido y marcador **por HTTPS**. Por HTTP Safari no muestra el logo: por eso el audio tiene que ir por HTTPS. |
| **Computadoras (Edge/Chrome)** | Probado automáticamente (`probar-radio.mjs`): reproducción, volumen, reconexión. |
| **Android (Chrome)** | **No probado en un teléfono real.** Usa los mismos mecanismos estándar (audio HTML y Media Session) y se espera que funcione, con notificación y logo. Queda como prueba obligatoria antes de anunciarla. |
| Pasada final con el servidor real | Pendiente en los tres: hay que repetir la prueba del iPhone y la de Android con `https://radio.lareddeportivatv.com`. |

## 5. ¿Funciona solo con la notebook?

**Sí, por diseño.**
- La notebook ejecuta Broadcast Studio con FFmpeg y manda el audio al VPS por Internet. La PC principal no participa.
- La PC principal hoy **sí** es necesaria solo para las pruebas: el Icecast local y el túnel están acá. Con el VPS, deja de serlo.
- Broadcast Studio es portátil: la prueba de portabilidad dio 110/110, sin rutas de esta PC.
- Las credenciales se cargan **en la notebook**, porque el cifrado de Windows no se traslada entre equipos.

## 6. ¿Todo se instala y configura desde Broadcast Studio?

**Casi todo.** Radio → «Preparar esta computadora» (asistente):

| Componente | Desde Broadcast Studio |
|---|---|
| FFmpeg | **Sí.** Instalador oficial por winget, con tu confirmación y sin permisos de administrador. |
| VB-CABLE (cable de audio virtual) | **Sí, con tu confirmación**: es un controlador. Windows pide permiso y a veces reiniciar. Hacerlo con tiempo, nunca antes de un partido. |
| Salida de audio de vMix hacia el cable | **No, a propósito**: Broadcast Studio no modifica vMix. Se hace una vez a mano: vMix → Settings → Audio Outputs → una salida libre → CABLE Input con el Master. Falta confirmarlo en el vMix real. |
| Servidor (dirección, contraseña de emisión, clave de la web) | **Sí**: Radio → Configuración avanzada → entorno **Producción**. Las credenciales quedan en el Administrador de credenciales de Windows. Hoy el entorno Producción solo trae la API de la web; falta cargar el servidor cuando exista. |
| Icecast local | Solo para pruebas; no hace falta para transmitir. |
| VPS, DNS y HTTPS | **No**: se hacen una sola vez en el servidor (punto 2). |

## 7. Qué hacer en cada partido (cuando esté en funcionamiento)

**Antes** (unos 15 minutos antes, en ENSAYO):
1. Abrir Broadcast Studio en la notebook → **Más › Preparación**: todo en verde, incluida la radio.
2. **Radio**: audio «CABLE Output», calidad 96 kbps. Tocar **Probar fuente**: el medidor se tiene que mover con el sonido de vMix.
3. Comprobar que el marcador de vMix se lee (los nombres de los equipos aparecen en el panel).

**Durante:**
4. **Emitir**: pasa por «Conectando» y queda en **Al aire** cuando el servidor confirma que recibe. La web muestra «En vivo» en menos de 10 s.
5. Nada más: marcador, partido y reloj se envían solos. Los goles se ven en la web 10 s después, para ir junto con el audio.
6. Si aparece «Reconectando», no hay que tocar nada: vuelve sola. «Sin señal de audio» significa que vMix no manda sonido al cable: revisar la salida en vMix.
7. Radio y video son independientes: si se corta uno, el otro sigue.

**Después:**
8. **Detener la radio**. La web muestra «La transmisión terminó».
9. Cerrar Broadcast Studio normalmente: no quedan procesos de FFmpeg.

## 8. Limitaciones: estabilidad, oyentes y ancho de banda

**Medido con FFmpeg e Icecast reales en esta PC:**

| Medida | Valor |
|---|---|
| Consumo de FFmpeg en la notebook | ~1 % de un núcleo y ~18 MB, estable 60 min. A confirmar en la notebook con vMix y YouTube transmitiendo. |
| Subida de Internet en la cancha | **96 kbit/s**, una sola vez, sin importar cuántos oyentes haya. |
| Atraso del oyente | 2–5 s al entrar al inicio; hasta ~8 s si entra a mitad. |
| Recuperación | FFmpeg cerrado: oyente de vuelta en ~3 s. Servidor caído 12 s: oyente de vuelta en ~9 s. |

**Cantidad de oyentes:**

| Límite | Hasta dónde llega |
|---|---|
| Servidor (OVH VPS-1, 500 Mbit/s) | ≈ 4.900 oyentes a la vez, a 96 kbps. Icecast viene limitado a 100: hay que subir ese límite al configurarlo. |
| Cloudflare gratis | La consulta de estado de la web limita a **≈ 280 oyentes simultáneos** en un partido de 2,5 h. Si se pasa, Cloudflare da error en **todas** las páginas dinámicas del sitio hasta las 21:00. Para más, Workers Paid (US$5/mes), contratado **antes** del partido grande, o un cambio chico para que el reproductor lea el estado desde el VPS (no implementado). |
| Supabase | Insignificante (menos de 1 MB por hora). |
| Transferencia | 43 MB por oyente por hora. Por ejemplo, 100 oyentes × 3 partidos de 2 h por semana ≈ 180 GB/mes, incluido en el tráfico ilimitado del VPS. |

**Estabilidad:** depende sobre todo de la conexión de la cancha y del VPS. No hay una prueba de carga con miles de oyentes sobre HTTPS: **no se afirma** que el VPS soporte 5.000 hasta medirlo.

## Plan propuesto para tenerla en el aire (cada paso con tu autorización)

| Paso | Quién | Toca producción |
|---|---|---|
| 1. Contratar el VPS (gasto mensual) | Vos | No |
| 2. DNS `radio` en Cloudflare | Vos o yo, con tu autorización | DNS |
| 3. Icecast + Caddy + HTTPS en el VPS y prueba de audio | Yo, por SSH, con tu autorización | No (servidor nuevo) |
| 4. Migración M8 en la base de producción + verificación 05 | Yo, con tu autorización | **Sí** |
| 5. Publicar la web con la radio (avance directo de `cloudflare-prueba`) | Yo, con tu autorización | **Sí** |
| 6. Panel → Radio: direcciones y clave para Broadcast Studio | Vos o yo | Datos |
| 7. Notebook: asistente de radio, VB-CABLE, salida en vMix y entorno Producción | Vos, con una guía | No |
| 8. Prueba completa con un partido de prueba: iPhone y Android reales, pantalla bloqueada, corte de Internet | Vos y yo | — |
| 9. Anunciarla (acceso en el menú o la portada) | Decisión tuya | Sí |

Nada de esto requiere rehacer componentes: son configuración, publicación y pruebas.
