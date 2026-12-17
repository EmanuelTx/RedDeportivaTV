# RedDeportiva Radio: publicada para la final

Publicada el 17/12/2026 en **https://lareddeportivatv.com/radio/**. Al terminar quedó **fuera del aire**.

QR (lleva a esa dirección, comprobado): [`docs/radio-publicada/qr-radio.png`](radio-publicada/qr-radio.png)

---

## 1. Qué quedó publicado

| Parte | Estado |
|---|---|
| Web (Cloudflare Pages, rama `cloudflare-prueba`) | Commit `3426db5`. Antes estaba `bf1b91f`. |
| Base de producción | Se aplicaron M8 (radio), M10 (estado directo) y la configuración del servidor (local, no versionada). Las verificaciones dieron **79/79 y 24/24**. Los conteos de coberturas, fotos, partidos, días y usuarios quedaron **sin cambios**. |
| Servidor de audio | Caster.fm gratuito, el mismo que ya usa la notebook. Se escucha con el **reproductor oficial de Caster**. |
| Respaldo previo | Base: `C:\Users\toggl\RedDeportivaTV\respaldos\produccion\snapshots\2026-12-17_180058_semanal` (verificado). Código: `%LOCALAPPDATA%\RedDeportivaTV-dev\respaldos-publicacion\2026-12-17_antes_radio\`. |
| M9 (protección entre computadoras) | **No** está en producción, a propósito. Se explica en el punto 7. |

### Cómo sabe la web que estamos al aire
Lo decide la base, sin intervención y sin estados falsos:

1. **Sondeo de Caster.** Cada 10 s la base consulta el estado público de Caster. Si Caster recibe audio, estamos al aire; si no, no.
2. **Aviso de Broadcast Studio (respaldo).** Si Caster no responde, la base usa el aviso que manda Broadcast Studio cada minuto. Ese aviso dice «FFmpeg ok» solo cuando realmente está emitiendo.
3. Si no pasa ninguna de las dos cosas, la web muestra **«Ahora no estamos al aire»**.

### Consumo de Cloudflare
- Los visitantes consultan el estado **directo a Supabase**, sin pasar por las Functions de Cloudflare.
- En producción se midieron 4 páginas con 4 consultas directas y **0** llamadas a `/api/en-vivo`.
- `/api/en-vivo` queda solo como respaldo automático.
- Más oyentes ya no gastan el cupo diario de 100.000 Functions del resto del sitio.
- Las páginas siguen usando Functions como antes. No cambió nada para quien no escucha.

### Lo que ve la gente
**Al aire**
- Cinta roja «RADIO EN VIVO» en todas las secciones.
- «EN VIVO» en el menú.
- Tarjeta en la portada.
- En /radio/: marcador, reloj, período, título (campeonato · categoría · fase), escudos y patrocinadores.

**Fuera del aire**
- «Ahora no estamos al aire».
- No se muestra ninguna próxima transmisión, porque no hay un dato real cargado. No se inventa nada.

---

## 2. Notebook: pasar de Pruebas a Producción (una sola vez, hoy o mañana antes del partido)

No hace falta reinstalar. La 1.12.0-pruebas.1 que ya tiene es compatible.

Las credenciales de Pruebas **no pasan solas** a Producción. Cada entorno guarda las suyas en Windows, así que hay que volver a cargar las 3 marcadas con ★.

1. **Crear la clave de la web** (en el navegador de la notebook):
   1. Entrá a `https://lareddeportivatv.com/admin/` con tu usuario.
   2. Abrí **Radio → Claves para RDTV Broadcast Studio → Crear clave**.
   3. Nombre: `Notebook`.
   4. **Copiala**: se muestra una sola vez y empieza con `rdtvr_`.
2. Abrí Broadcast Studio → **Radio → Configuración avanzada**.
3. **Entorno → Producción** y aceptá la confirmación.
4. ★ **Token de la API de Caster**:
   1. Entrá a la consola de Caster → **API Token**.
   2. Copiá el **Private Token**, pegalo y tocá **Guardar**.
5. Tocá **Completar el servidor con mi cuenta de Caster**.
   - ★ Se completan solos el servidor, el puerto, el punto de montaje y la **contraseña de emisión**.
6. **Dirección de la API**: tiene que decir `https://lareddeportivatv.com/api/radio/control`. Si está vacía, escribila.
7. ★ **Clave de la web**:
   1. Pegá la clave `rdtvr_…` del paso 1 y tocá **Guardar**.
   2. Tocá **Probar conexión con la web**. Tiene que decir **«La web respondió correctamente»**.
8. **Calidad: 96 kbps.** Es el máximo del plan gratuito de Caster: con más, Caster apaga el servidor.
9. **Título (campeonato · categoría)**: por ejemplo `Nombre del campeonato · Categoría · Final`. Es lo que la web muestra arriba del marcador.
10. Dejá activadas las casillas **Marcador**, **Nombres de los equipos** y **Reloj del partido**.

### Escudos y patrocinadores (en la web, una sola vez)
- En `lareddeportivatv.com/admin/` → **Radio**, escribí los equipos **con el mismo nombre que tiene el marcador de vMix**. Aparecen las tarjetas de **Escudos**: subí el escudo original de cada uno.
- Queda guardado para todos los partidos de ese equipo. Sin escudo, la web muestra las iniciales.
- Patrocinadores (si corresponde): **Radio → Patrocinadores de la radio**.

### Qué datos NO se copian solos al pasar a Producción
| Dato | Dónde se vuelve a cargar |
|---|---|
| Token privado de Caster | Paso 4 |
| Contraseña de emisión de Caster | Paso 5 (sale sola con el token) |
| Clave de la web `rdtvr_` | Pasos 1 y 7 (es nueva; la de Pruebas no sirve) |
| Servidor, puerto y montaje | Paso 5 |
| Dirección de la API | Paso 6 (normalmente ya está) |

Las publicidades, los perfiles, el marcador, los presets de vMix y las demás configuraciones **no cambian**.

Para volver a Pruebas: **Entorno → Pruebas**. Cada entorno conserva sus propias credenciales.

---

## 3. Mañana: empezar y terminar

**Empezar** (2–3 minutos antes del partido)
1. Abrí vMix con el marcador del partido.
2. Abrí Broadcast Studio → **Radio**. Revisá que diga **Producción**.
3. Tocá **Emitir**. Si el servidor de Caster estaba apagado, se enciende solo.
   - En menos de 15 s Broadcast Studio dice **Al aire**.
   - En unos 20 s la web muestra **RADIO EN VIVO** sola. Medido en producción: 19 s.
4. Comprobación con el celular, en datos móviles: abrí `lareddeportivatv.com/radio/`, tocá ▶ y luego **PLAY** en el reproductor de Caster.

**Durante el partido**
- Los goles, el período y el reloj pasan solos del marcador de vMix a la web.
- El marcador de la web va con unos segundos de atraso para no adelantarse al audio: un gol tardó 15 s en verse.

**Terminar**
- Tocá **Detener la radio**.
- En segundos la web vuelve a «Ahora no estamos al aire» y desaparece la cinta. Medido: 5 s.
- El servidor de Caster se apaga solo unos minutos después.

**Una sola computadora emite.** No toques «Emitir» en la PC principal ni en otra computadora.

---

## 4. Emergencias

**El video no depende de la radio.** La radio es un proceso aparte (FFmpeg). Aunque falle la web o Caster, vMix y la transmisión de video siguen.

| Qué pasa | Qué hacer |
|---|---|
| Broadcast Studio dice «Reconectando» | No toques nada: reintenta solo. Si en 1 minuto no vuelve, mirá la conexión a internet de la notebook. |
| Broadcast Studio se cerró de golpe | Se vuelve a abrir solo y ofrece recuperar. **La radio no vuelve sola:** tocá **Emitir** otra vez. |
| Caster no enciende el servidor | Entrá a la consola de Caster → **Start Server** y después tocá **Emitir**. |
| La web dice «no estamos al aire» pero Caster suena | 1. En Broadcast Studio, tocá **Probar conexión con la web**. Si falla, la clave está mal: creá otra (paso 1) y pegala (paso 7). <br>2. Igual la web vuelve sola en cuanto la base ve el audio en Caster: pasa cada 10 s. |
| La web entera no anda | El audio sigue en Caster: los que ya escuchan no se cortan. Para nuevos oyentes, compartí el enlace del reproductor oficial que da la consola de Caster. |
| Hay que apagar la radio de la web ya mismo (sin Broadcast Studio) | En `lareddeportivatv.com/admin/` → **Radio → Apagar la radio**. La web deja de mostrarla al instante. |
| Un oyente dejó de escuchar después de un corte | Cuando el audio vuelve, la web muestra «La transmisión se restableció. Si dejaste de escuchar, pulsá PLAY para continuar.» (medido: 41 s desde el corte). El reproductor de Caster no reanuda solo: es una limitación del plan gratuito. |

**Volver atrás la web** (solo si la radio rompiera algo del sitio; no pasó en las pruebas):
- Cloudflare → proyecto **reddeportivatv** → **Deployments**.
- En el despliegue anterior a `930c1cf` (el de `bf1b91f`), tocá **Rollback**.
- La base puede quedar como está: con la radio apagada no muestra nada.

---

## 5. Resultados de las pruebas reales

**Prueba técnica en producción** (17/12/2026)
- Recorrido completo: Internet → Caster gratuito → API → base → web pública, con un navegador sin sesión.
- Voz «Prueba técnica de RedDeportiva Radio», título «PRUEBA TÉCNICA», «Equipo A / Equipo B».
- Resultado: **24 de 25** comprobaciones. La que falló era un error de mi guion: esperaba `/noticias/` y el sitio usa `/noticias`. Se corrigió y se volvió a comprobar aparte (ver abajo).

| Comprobación | Resultado |
|---|---|
| HTTPS sin iniciar sesión: `/`, `/radio/`, `/noticias/`, `/coberturas/` | 200 |
| Antes de empezar: «no estamos al aire» | ✔ |
| Caster recibe el audio | 1,8 s |
| La base confirma «al aire» | 1 s después de «Emitir» |
| /radio/ abierta pasa sola a EN VIVO, sin recargar | 19 s |
| La base consulta a Caster por su cuenta | ✔ (servidor «ok») |
| Título, equipos y marcador públicos | ✔ |
| Reproductor oficial de Caster, sin enlace directo del audio | ✔ |
| Portada en celular: «Escuchar en vivo» | ✔ |
| Cinta «RADIO EN VIVO» en otras secciones | ✔ |
| Un gol se ve sin recargar | 15 s (incluye el atraso a propósito) |
| Cambio de período (2T) | ✔ |
| Corte de la emisión detectado, sin estado falso | 17 s |
| Aviso de reconexión al volver | 41 s desde el corte |
| Al terminar: fuera del aire / sin cinta | 0–5 s |
| Errores de JavaScript | 0 |

**Navegación sin cortar el audio** (reproductor oficial abierto)
- Al pasar de sección, el reproductor de Caster es **el mismo elemento y no se recarga**.
- Computadora: hacia Noticias.
- Celular, con el panel minimizado: Noticias → Coberturas → Inicio.

**Resto del sitio después de publicar**
- Todos los enlaces de la portada responden 200.
- Las únicas diferencias con la portada anterior son la radio.
- Inicio, noticias, coberturas, agenda, día y cobertura real: sin imágenes rotas, sin desbordes y sin errores de JavaScript, en computadora y celular.

**Otras pruebas automáticas**

| Prueba | Resultado |
|---|---|
| Estado directo | 12/12 |
| Cinta | 18/18 |
| Indicadores | 31/31 |
| Reproductor propio | 128 OK |
| Caster simulado | Pasó |
| Vista previa en Cloudflare con la base de PRUEBAS | 22/24 (las 2 fallas eran del guion, corregidas) |

**Capturas reales del sitio publicado:** `docs/radio-prueba-tecnica/produccion/`

---

## 6. Limitaciones pendientes

- **iPhone:** el audio sigue con la pantalla bloqueada, pero sin controles ni título en la pantalla de bloqueo. El reproductor oficial de Caster no los ofrece y no se puede modificar.
- **Android real y iPhone real:** falta tu validación personal con el QR.
- **Corte de audio:** el reproductor de Caster no reanuda solo. La web avisa al oyente para que pulse PLAY.
- **Límites del plan gratuito de Caster:** 400 oyentes a la vez y 96 kbps como máximo. Caster puede cortar el plan gratuito cuando quiera.
- **Próxima transmisión:** no se muestra porque no hay dónde cargarla con datos reales.
- **Protección entre computadoras (M9):** no está en producción. La 1.12.0 no la usa, así que no protegería nada y sumaba riesgo para mañana.
  - Protección de hoy: solo la notebook tendrá la clave de producción.
  - Esta PC guarda en el Administrador de credenciales una clave temporal de la prueba técnica, «Prueba técnica (temporal, revocar después)». No la usa ningún programa. Después de la final, revocala en **Radio → Claves**.
- **Primer GOL de la 1.12.1:** sigue pendiente, sin relación con la radio publicada.
