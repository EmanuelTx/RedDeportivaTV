# Prueba de la radio en un iPhone real (red de la casa)

Esta prueba la hace la persona responsable con su propio iPhone. Hasta que no esté hecha, **ninguna prueba de
iPhone se considera aprobada** (las pruebas automáticas con el motor de Safari en Windows no reproducen audio real
ni la pantalla bloqueada).

## Antes de empezar (en la computadora)

Lo deja preparado quien desarrolla (ver `RADIO_INSTALACION.md` §6):

- Sitio local en la red: `RDTV_RED=1 node servidor-local.mjs` (proyecto de PRUEBAS, nunca producción).
- Audio de prueba en la red, **con Icecast real**: `node radio/icecast-local.mjs --red --puerto 8010` + FFmpeg
  real enviando el relato en bucle (alternativa: `node radio/icecast-simulado.mjs --red`, puerto 8150).
- En el panel de PRUEBAS, Radio → dirección del audio `http://<IP de la computadora>:8010/vivo`, radio encendida.
- Si Windows muestra «Alerta de seguridad de Windows» para **Node.js** o **Icecast**, permitir **solo Redes privadas**.
- El iPhone tiene que estar en el **mismo Wi-Fi** que la computadora.

Al terminar se apaga todo (los servidores solo escuchan en la red de la casa, no en internet).

## Dirección en Safari

    http://192.168.100.131:8140/

(La IP puede cambiar si el router la reasigna; quien prepara la prueba la confirma.)

## Lista de comprobación

Marcar cada punto con ✔ (funciona), ✘ (no funciona) o «?» (dudoso) y anotar lo que se vio.

| # | Qué hacer | Qué debería pasar |
|---|---|---|
| 1 | Abrir la dirección. En la portada tocar **«Escuchar»** de la radio. | Suena el relato en 1 a 3 s. Aparece el mini reproductor abajo. |
| 2 | Tocar **pausa** y después **reproducir** en el mini reproductor. | Se detiene y vuelve a sonar (retoma en vivo, no donde quedó). |
| 3 | Con la radio sonando, navegar: Coberturas, Noticias, Agenda, volver a Inicio. | **El audio no se corta** al cambiar de sección y el mini reproductor sigue visible. |
| 4 | Comprobar que el mini reproductor **no tapa** botones ni texto importante (arriba y abajo de cada página). | Todo se puede tocar. |
| 5 | **Bloquear la pantalla** con la radio sonando. | Sigue sonando con la pantalla bloqueada. |
| 6 | Con la pantalla bloqueada, mirar los **controles de la pantalla de bloqueo**. | Aparece «RedDeportiva Radio» con el partido; pausa/reproducir funcionan. (Ver nota sobre HTTP abajo.) |
| 7 | Desbloquear, salir a otra app (por ejemplo WhatsApp) 1 minuto y volver. | Sigue sonando en segundo plano; al volver, la página está bien. |
| 8 | **Reconexión:** con la radio sonando, poner **modo avión 10 s** y sacarlo. | La radio vuelve a sonar **sola** en menos de ~30 s, sin tocar nada. |
| 9 | Abrir **/radio/** y mirar la ficha del partido (escudos, marcador, patrocinador). | Se ve completa, sin textos cortados ni elementos superpuestos. |
| 10 | Girar el teléfono (horizontal) y volver. | Nada se rompe. |
| 11 | Opinión general: tamaño de botones, claridad, colores. | Anotar lo que se mejoraría. |

## ¿Limita algo usar HTTP en lugar de HTTPS?

- **Reproducir, pausar, navegar, pantalla bloqueada, segundo plano y reconexión:** no dependen de HTTPS. Se pueden
  aprobar con esta prueba.
- **Controles de la pantalla de bloqueo (punto 6):** dependen de la «Media Session» de Safari. El reproductor la usa
  solo si el navegador la ofrece y funciona igual sin ella. Si en HTTP **no** aparecen los controles o la portada
  del partido, **no se debe dar por fallado**: hay que repetir solo ese punto en HTTPS.
- **En el sitio real** todo va por HTTPS (y el audio también, por eso el servidor de radio lleva certificado). Una
  prueba en HTTPS necesita una de estas opciones, que requieren autorización previa:
  1. Una vista previa de Cloudflare Pages (`*.pages.dev`) con datos de PRUEBAS y un audio con HTTPS: implica
     publicar una rama de prueba.
  2. Un túnel temporal (por ejemplo Cloudflare Tunnel): expone la computadora a internet mientras dura la prueba.
  3. Esperar al servidor de radio real (VPS con HTTPS) y hacer ahí la prueba final.
  La opción recomendada es la 3 para la aprobación definitiva; esta prueba en la red de la casa sirve para todo lo
  demás.
