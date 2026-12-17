# RedDeportiva Radio con Caster.fm gratuito: compatibilidad y guía de prueba (16/12/2026)

Investigación de solo lectura sobre la documentación pública de Caster.fm. **No se creó ninguna cuenta ni se modificó la web de producción.** Lo marcado *(probar)* no está documentado y se confirma en la prueba.

## 1. Conclusión corta

| Pieza | ¿Funciona con Caster.fm gratis? |
|---|---|
| **Broadcast Studio → Caster** (emisión) | **Sí, sin cambiar el programa.** Caster usa Icecast 2 con usuario `source`, servidor, puerto, montaje y contraseña, que es exactamente lo que BS ya pide. *(probar: FFmpeg no figura en su lista, pero dicen que acepta «cualquier» emisor Icecast 2)* |
| **Aviso «al aire»** en la web y en BS | **Probablemente sí.** Caster publica un estado público en formato Icecast: `https://servidor:puerto/status-json.xsl`. En BS y en la web alcanza con cargar esa dirección en «dirección de estado». *(probar con `caster-estado.mjs`)* |
| **Nuestro propio reproductor** (`<audio>`, pantalla de bloqueo con logo y partido) | **No, en el plan gratuito.** Su documentación dice que los usuarios gratuitos «solo podrán usar esos reproductores» (los de Caster). El enlace directo del audio requiere un token especial y es una ventaja del plan pago (Cloud Plus, ~US$34/mes). |
| **Integración legal en la web** | **Sí, con su reproductor oficial incrustado.** Es un recuadro (iframe) con su código, que admite tema oscuro y nuestro color rojo. Requiere 3 enlaces ocultos a caster.fm **obligatorios**; sin ellos el reproductor no carga. |
| **Marcador y diseño de la página** | **Sí.** El marcador, el logo, el partido y el diseño de `/radio` siguen siendo nuestros. Integración ya preparada: ver sección 2. |

**Qué se pierde frente al servidor propio:**
- La pantalla de bloqueo con nuestro logo y el partido, que aprobaste en el iPhone. **Comprobado (16/12/2026, iPhone del responsable):** con Caster la pantalla bloqueada no muestra controles multimedia, logo ni datos del partido.
- El control del volumen y el diseño del botón: los dibuja Caster.
- **Comprobado (16/12/2026, iPhone del responsable):** el audio de Caster **sigue sonando** con el teléfono bloqueado. Android bloqueado: falta probar.
- No hay forma de saber desde nuestra página si el oyente le dio play: el recuadro es de otro dominio. Las estadísticas de oyentes salen de su estado público.

**Límites del plan gratuito (según Caster):**
- 400 oyentes a la vez y hasta 96 kbps. Si se supera el bitrate, el servidor se apaga solo y mandan un aviso.
- Sin tope de transferencia.
- El servidor se apaga solo un tiempo después de que deja de llegar audio; no dicen cuánto. Antes de transmitir hay que encenderlo con el botón «Start Server» de su consola. Su API también permite encenderlo con un token privado, pero eso queda para más adelante.
- Pueden terminar el uso gratuito «por cualquier motivo o sin motivo».
- Publicidad: en la página de radio que arman ellos. **No insertan publicidad en el audio.** No está documentado si el recuadro incrustado muestra publicidad *(probar)*.
- No hay ninguna regla sobre transmisiones deportivas. Los derechos de lo que se transmite son responsabilidad nuestra: transmitir los partidos que ya transmitimos por YouTube está en las mismas condiciones.

## 2. Integración preparada (rama `radio-en-vivo`, 17/12/2026 — NO publicada)

**Nuestro reproductor no se eliminó ni se modificó.** Se agregó un segundo modo, «reproductor externo», que se activa solo según la dirección del audio cargada en el panel (Radio → Servidor de audio):

| Dirección del audio en el panel | Qué reproductor usa la web |
|---|---|
| `https://radio.lareddeportivatv.com/vivo` (o cualquier Icecast) | **El nuestro**, completo: `<audio>`, pantalla de bloqueo con logo y partido, volumen, ahorro de datos, reconexión propia |
| `https://www.caster.fm/reproductor/TOKEN-PÚBLICO/CANAL` | **El oficial de Caster.fm** dentro de nuestro panel de radio |

Volver a nuestro reproductor = volver a pegar la dirección de Icecast. Sin rediseño, sin publicar código nuevo.
Si mañana hay otro proveedor con reproductor obligatorio, se agrega en el mismo lugar (`proveedorDe()` en `js/radio.js`).

**Qué se mantiene igual con Caster:**
- barra de radio abajo en todas las páginas;
- panel desplegable con torneo, equipos, escudos, **marcador**, reloj, «En vivo / Fuera del aire», patrocinadores, «Ver con video» y «Compartir»;
- página `/radio/` con nuestro diseño y nuestro ▶ grande;
- navegación por el sitio **sin cortar el audio**;
- el aviso «al aire» de la portada.

**Qué cambia con Caster:**
- dentro del panel, nuestro ▶ grande, la onda y el volumen ceden el lugar al reproductor de Caster, con tema oscuro y nuestro rojo `#e30613`;
- nuestro ▶ (barra, portada y `/radio/`) abre el panel donde está el reproductor de Caster, y ahí se toca su ▶. Caster no permite controlar su reproductor desde afuera.

**Detalles técnicos:**
- **Sin cambios en la API ni en la base de datos.** La dirección con el token pasa la validación actual (`url_audio_valida`). El token público es público por diseño.
- Hay **un solo reproductor de Caster por visita**, dentro del panel flotante, para que no se recargue al navegar.
- El código de Caster **no se descarga hasta que la persona toca «Escuchar»** (privacidad y datos).
- Al cerrar la radio se quita el reproductor de Caster y el audio se corta.
- Se respetan las condiciones de Caster: su reproductor sin modificar y los 3 enlaces obligatorios.
- **Archivos tocados:**
  - `js/radio.js`: modo externo;
  - `css/radio.css`: estilos del recuadro;
  - `admin/js/radio.js`: ayuda del panel;
  - versiones de caché en `index.html`, `functions/_lib/plantilla.js` y `functions/radio/index.js`.

**Pruebas automáticas (simuladas, sin Internet):**

| Prueba | Resultado |
|---|---|
| `pruebas/entorno/radio/probar-caster.mjs`, modo Caster, Edge (computadora y celular) | **55/55** |
| `pruebas/entorno/radio/probar-caster.mjs`, modo Caster, WebKit (motor de Safari) | **55/55** |
| `probar-radio.mjs`, nuestro reproductor, Edge | **128/128**, sin cambios |
| `probar-radio.mjs`, nuestro reproductor, WebKit | **100/100**, sin cambios |
| `probar-panel-radio.mjs`, panel | **52/52** |

Detalles:
- En el modo Caster, el reproductor de Caster es una imitación local que aplica su misma regla de los 3 enlaces.
- En el panel, la primera corrida tuvo un error 404 de un recurso que no se repitió.

**Lo que estas pruebas NO demuestran:** que el reproductor real de Caster suene, su comportamiento con el teléfono bloqueado, su atraso, su reconexión ni su publicidad. Eso es la sección 4.

## 3. Guía: crear la cuenta y probar (sin pagar nada)

### Paso 1 — Crear la cuenta (lo hacés vos)
1. Entrá a **https://cloud.caster.fm/register**.
2. Usá correo y contraseña. **No pide tarjeta.** Si en algún momento aparece una pantalla de pago, «Upgrade», «Cloud Plus» o una prueba gratis de un plan pago, **cerrala**: no hace falta para nada de esto.
3. Las dos casillas de correos (estado del servicio, promociones) son opcionales. Recomiendo marcar solo la de **estado del servicio**.
4. Aceptá las condiciones y confirmá el correo.
5. Guardá la contraseña en tu gestor de contraseñas. No me la pases.

### Paso 2 — Anotar los datos de la consola
En la consola (https://cloud.caster.fm), buscá y anotá:
- en el bloque **Streaming Server**: el **servidor** (dominio), el **puerto**, el **montaje** (mountpoint) y la **contraseña de emisión** (broadcast password);
- en **API Tokens**: el **token público** (public token).

El servidor, el puerto, el montaje y el token público me los podés pasar: son públicos. El token público va en el código de cualquier web que use su reproductor.

**No me pases** la contraseña de emisión ni el token privado: esos se cargan solo en Broadcast Studio, que guarda la contraseña en el Administrador de credenciales de Windows.

### Paso 3 — Encender el servidor
En la consola, bloque **Streaming Server**, botón **Start Server**. Esperá a que diga que está encendido.

### Paso 4 — Emitir desde Broadcast Studio (en esta PC, con el perfil de PRUEBAS)
En **Radio → Configuración**, entorno **Pruebas**:

| Campo | Qué poner |
|---|---|
| Servidor | el dominio de Caster |
| Puerto | el de Caster |
| Punto de montaje | `/` + el mountpoint |
| Usuario de emisión | `source` |
| Conexión segura (TLS) | apagada para empezar; si no conecta, probar encendida |
| Contraseña de emisión | la contraseña de emisión de Caster |
| Dirección del estado (opcional) | `https://<servidor>:<puerto>/status-json.xsl` |
| Calidad | **96 kbps** (nunca más: el plan gratuito se apaga si se supera) |

Después, iniciar la radio desde el botón de la sección Radio, con VB-CABLE o la fuente que uses. No hace falta vMix al aire ni YouTube.

### Paso 5 — Escuchar y medir (yo me encargo cuando me pases los datos públicos)
1. **Estado:**
   ```powershell
   & "$env:LOCALAPPDATA\RedDeportivaTV-dev\node\node.exe" pruebas\entorno\radio\caster-estado.mjs https://SERVIDOR:PUERTO /MONTAJE
   ```
   Indica si el estado público sirve para el «al aire» de la web, pasándolo por el mismo lector que usa la web.
2. **Reproductor en nuestro diseño:** con el servidor local de pruebas, abrir `http://<IP de esta PC>:8140/_pruebas/caster` en la PC, el Android y el iPhone. Muestra el marcador de ejemplo y el reproductor oficial de Caster. Pegás el token público y probás:
   - que reproduzca;
   - bloquear el teléfono 5 minutos;
   - abrir otra app y volver;
   - pausar desde la pantalla de bloqueo;
   - qué muestra la pantalla de bloqueo;
   - si aparece publicidad.
3. **Apagado automático:** cortar la emisión y anotar cuántos minutos tarda el servidor en apagarse solo.
4. **Duración:** una emisión de prueba de al menos 2 horas, para ver que no se corte.

### Paso 6 — Decidir
- Si todo da bien: preparo el cambio de la web en pruebas (sección 2) para tu aprobación.
- Si el reproductor de Caster no sirve en el iPhone bloqueado, o la publicidad molesta, las opciones son: aceptar esa limitación, pagar Cloud Plus (que permite el enlace directo y nuestro propio reproductor), o volver a la opción del servidor propio.

## Archivos de prueba (no son parte del sitio)
- `pruebas/entorno/radio/caster-prueba.html`: página con nuestro diseño y el reproductor oficial. Se sirve en `/_pruebas/caster` desde `servidor-local.mjs`.
- `pruebas/entorno/radio/caster-estado.mjs`: lectura del estado público. No usa contraseñas.

## Fuentes (Caster.fm, consultadas hoy)
- Plan gratuito: https://www.caster.fm/free-cloud-stream-hosting/
- Reproductores incrustables y enlaces obligatorios: https://www.caster.fm/help/cloud/api-documentation/widgets-players/
- Estado del servidor: https://www.caster.fm/help/cloud/api-documentation/streaming-server-broadcast-status/
- Encendido por API: https://www.caster.fm/help/cloud/api-documentation/api-requests/
- Tokens: https://www.caster.fm/help/cloud/api-documentation/authentication/
- Otros emisores: https://www.caster.fm/help/cloud/broadcasting-tutorials/other-broadcast-software/
- Condiciones: https://www.caster.fm/terms-of-service/ · Derechos de autor: https://www.caster.fm/copyrights-policy/
- Plan pago (para comparar): https://www.caster.fm/free-cloud-stream-hosting/cloud-plus-streaming-hosting/

## 4. Verificación con Caster real, antes de publicar

**Requisito:** la cuenta creada (sección 3, pasos 1 a 3) y los datos públicos: servidor, puerto, montaje y token público.

**Cómo se arma la prueba:**
- Todo se prueba con la **web de PRUEBAS**: la base de datos de pruebas y el servidor local.
- En el panel de pruebas, Radio → Servidor de audio, se carga:
  - dirección del audio: `https://www.caster.fm/reproductor/TOKEN/CANAL`;
  - dirección del estado: `https://SERVIDOR:PUERTO/status-json.xsl`;
  - el montaje.
- Producción no se toca.
- Para el iPhone hace falta HTTPS. Opciones:
  - el túnel temporal que usamos en la prueba de la pantalla de bloqueo;
  - una vista previa de Cloudflare Pages de esta rama (`*.pages.dev`, no indexada). **Pedirá tu autorización: es una publicación de prueba**.

| # | Qué se verifica | Cómo | Aprobado si… |
|---|---|---|---|
| 1 | **iPhone bloqueado** | Escuchar desde la web, bloquear 10 min; anotar qué muestra la pantalla de bloqueo y si pausa/reanuda desde ahí | Suena los 10 min sin cortes |
| 2 | **Android bloqueado** | Igual que el 1, en Chrome | Ídem |
| 3 | **Cambiar de aplicación** | Con la radio sonando, abrir WhatsApp, cámara, YouTube; volver | Sigue sonando (YouTube con sonido puede pausarla: es del sistema, se anota) |
| 4 | **Broadcast Studio** | Emitir desde BS, perfil de pruebas, con VB-CABLE: conectar, cortar y reconectar, cerrar BS | BS muestra «al aire»; reconecta solo; los oyentes del estado coinciden |
| 5 | **Marcador automático** | Cambiar el marcador y el reloj en BS durante la emisión | La web se actualiza sola (≤ 20 s + atraso configurado) |
| 6 | **Detección «al aire»** | `caster-estado.mjs` + portada: emitir → «En vivo»; cortar BS → «Fuera del aire» | Coincide con la realidad en < 1 min, sin falsos «en vivo» |
| 7 | **Publicidad del proveedor** | Mirar el reproductor incrustado 2 h, en computadora y celulares; capturas | Se documenta qué aparece y con qué frecuencia; vos decidís si se acepta |
| 8 | **Atraso del audio** | En vMix, un sonido corto; cronómetro desde que suena en la PC hasta que se oye en el teléfono. Tres veces | Se mide en segundos y se ajusta «Atraso del marcador» del panel a ese valor |
| 9 | **Cortes de Internet** | a) Oyente: modo avión 10 s y 60 s. b) Emisión: desconectar la red de la PC emisora 10 s y 60 s | a) Se anota si el reproductor de Caster se recupera solo o hay que tocar ▶. b) BS reconecta; se anota si el servidor gratuito se apagó (idle timeout) y hubo que tocar «Start Server» |
| 10 | **Junto con vMix y el video** | En la notebook: vMix transmitiendo a YouTube (o a un destino de prueba) + BS radio, 2 h | Sin cuadros perdidos nuevos en vMix, subida estable; la radio usa ~0,1 Mbit/s de subida |
| 11 | **Apagado por inactividad** | Cortar la emisión y medir cuánto tarda el servidor en apagarse solo | Se conoce el margen ante cortes reales |

**Lo que hacen tus manos y lo que hago yo:**
- 1, 2, 3, 7 y 8 necesitan los teléfonos y tus oídos.
- 4, 5, 6, 9b, 10 y 11 los puedo conducir y medir yo en esta PC o en la notebook, con tu autorización para el uso real de vMix.
- **Nada de esto se publica en lareddeportivatv.com.** Al terminar te entrego la tabla con resultados reales y capturas, y recién ahí decidís si se publica.

## 5. Pantalla bloqueada y metadatos con Caster gratuito (16/12/2026, pruebas reales)

**iPhone real (Safari), comprobado por el responsable:** el audio **sigue sonando** con la pantalla bloqueada. Lo que no aparece son los **controles multimedia, el logo y los datos del partido** en la pantalla bloqueada. Para pausar hay que volver a la página. La web lo dice así y no promete más (ver `functions/radio/index.js`).

| Lo que se quería | Con Caster gratuito | Por qué |
|---|---|---|
| Logo, equipos, marcador, controles e información en la pantalla bloqueada | **No es posible** | La pantalla bloqueada la llena la API Media Session **del documento que reproduce el audio**. El audio suena dentro del marco (iframe) de Caster, de otro dominio. Revisado el código oficial del reproductor (`streamPlayer.js`): no usa Media Session (ni `MediaMetadata` ni `setActionHandler`) y no ofrece ninguna API para controlarlo desde nuestra página (`embed.js` solo avisa que cargó). Lo que nuestra página ponga en `navigator.mediaSession` no se aplica al audio de otro documento. Para que el audio sea nuestro haría falta la dirección directa del stream: no se extrae (pedido del responsable) y en el plan gratuito el «Direct stream link» es pago. Que iOS no muestre nada es coherente con que Safari no lleve a la pantalla bloqueada el audio de un marco de otro sitio (inferencia, no confirmada en documentación de Apple). |
| Truco de audio silencioso propio con nuestros datos | **Descartado** | Mostraría datos y botones que no controlan el audio real de Caster (pausa engañosa) y puede cortar el audio del marco en iOS. |
| Título del partido en el reproductor de Caster («Unknown») | **Sí, probado** | Mecanismo estándar de Icecast `admin/metadata?mode=updinfo` con la misma clave de emisión: respuesta «Metadata update successful»; el reproductor oficial mostró «Atlético Oriente 2-1 Sportivo Paraná · EN VIVO» (acentos correctos). Herramienta: `RedDeportivaTV-BroadcastStudio/pruebas/caster-metadatos.mjs`. |
| Descripción de la emisora («Unspecified description») | **Sí, probado** | FFmpeg con `-ice_description "Fútbol en vivo · RedDeportivaTV" -ice_genre Deportes -ice_url https://lareddeportivatv.com`: el servidor publicó los tres campos. Herramienta: `pruebas/caster-descripcion.mjs`. |

Notas:
- El título se borra cuando la fuente se reconecta: BS debe volver a enviarlo después de cada reconexión.
- Para no adelantar goles, BS debería enviar el título con el marcador **después** del retraso de la radio (hoy 8 s; latencia medida 5,6 s + búfer del navegador).
- Ambos cambios son de Broadcast Studio (agregar 3 argumentos a FFmpeg y un envío de título al cambiar el marcador). Quedan como **propuesta para la 1.12**; no se modificó BS.
- Con un proveedor propio (Icecast en un servidor nuestro) vuelve todo: nuestro reproductor ya implementa Media Session completa (logo, equipos, marcador, controles), probada en iPhone real por HTTPS.
