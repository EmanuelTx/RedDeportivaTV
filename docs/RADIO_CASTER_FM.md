# RedDeportiva Radio con Caster.fm gratuito: compatibilidad y guía de prueba (16/12/2026)

Investigación de solo lectura sobre la documentación pública de Caster.fm. **No se creó ninguna cuenta ni se modificó la web de producción.** Lo marcado *(probar)* no está documentado y se confirma en la prueba.

## 1. Conclusión corta

| Pieza | ¿Funciona con Caster.fm gratis? |
|---|---|
| **Broadcast Studio → Caster** (emisión) | **Sí, sin cambiar el programa.** Caster usa Icecast 2 con usuario `source`, servidor, puerto, montaje y contraseña, que es exactamente lo que BS ya pide. *(probar: FFmpeg no figura en su lista, pero dicen que acepta «cualquier» emisor Icecast 2)* |
| **Aviso «al aire»** en la web y en BS | **Probablemente sí.** Caster publica un estado público en formato Icecast: `https://servidor:puerto/admin/publicstats.json`. En BS y en la web alcanza con cargar esa dirección en «dirección de estado». *(probar con `caster-estado.mjs`)* |
| **Nuestro propio reproductor** (`<audio>`, pantalla de bloqueo con logo y partido) | **No, en el plan gratuito.** Su documentación dice que los usuarios gratuitos «solo podrán usar esos reproductores» (los de Caster). El enlace directo del audio requiere un token especial y es una ventaja del plan pago (Cloud Plus, ~US$34/mes). |
| **Integración legal en la web** | **Sí, con su reproductor oficial incrustado.** Es un recuadro (iframe) con su código, que admite tema oscuro y nuestro color rojo. Requiere 3 enlaces ocultos a caster.fm **obligatorios**; sin ellos el reproductor no carga. |
| **Marcador y diseño de la página** | **Sí.** El marcador, el logo, el partido y el diseño de `/radio` siguen siendo nuestros; solo cambia el botón de reproducción por el recuadro de Caster. |

**Qué se pierde frente al servidor propio:**
- La pantalla de bloqueo con nuestro logo y el partido, que aprobaste en el iPhone. El iPhone va a mostrar lo que muestre el reproductor de Caster *(probar)*.
- El control del volumen y el diseño del botón: los dibuja Caster.
- Que siga sonando con el teléfono bloqueado depende de su reproductor *(probar)*.
- No hay forma de saber desde nuestra página si el oyente le dio play: el recuadro es de otro dominio. Las estadísticas de oyentes salen de su estado público.

**Límites del plan gratuito (según Caster):**
- 400 oyentes a la vez y hasta 96 kbps. Si se supera el bitrate, el servidor se apaga solo y mandan un aviso.
- Sin tope de transferencia.
- El servidor se apaga solo un tiempo después de que deja de llegar audio; no dicen cuánto. Antes de transmitir hay que encenderlo con el botón «Start Server» de su consola. Su API también permite encenderlo con un token privado, pero eso queda para más adelante.
- Pueden terminar el uso gratuito «por cualquier motivo o sin motivo».
- Publicidad: en la página de radio que arman ellos. **No insertan publicidad en el audio.** No está documentado si el recuadro incrustado muestra publicidad *(probar)*.
- No hay ninguna regla sobre transmisiones deportivas. Los derechos de lo que se transmite son responsabilidad nuestra: transmitir los partidos que ya transmitimos por YouTube está en las mismas condiciones.

## 2. Qué haría falta cambiar en la web (propuesta, NO hecho)

Para publicar la radio con Caster haría falta un cambio chico en la web, en `js/radio.js` y `radio/index`:
- un modo «reproductor externo» que, en lugar de nuestro `<audio>`, muestre el recuadro oficial de Caster con su token público;
- el estado «al aire» seguiría saliendo de `estado_url`, ahora apuntado a `publicstats.json`;
- **sin cambios en la API ni en la base de datos**, si alcanza con guardar el token público en la configuración de la radio.

Lo preparo recién después de la prueba y con tu aprobación, primero en el entorno de pruebas.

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
| Dirección del estado (opcional) | `https://<servidor>:<puerto>/admin/publicstats.json` |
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
