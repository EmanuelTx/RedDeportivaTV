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
| 6 | Con la pantalla bloqueada, mirar los **controles de la pantalla de bloqueo**. | Aparece el logo, el partido y «RedDeportiva Radio · campeonato»; solo reproducir/pausa, sin ±10 s. (Ver nota sobre HTTP abajo.) |
| 7 | Desbloquear, salir a otra app (por ejemplo WhatsApp) 1 minuto y volver. | Sigue sonando en segundo plano; al volver, la página está bien. |
| 8 | **Reconexión:** con la radio sonando, poner **modo avión 10 s** y sacarlo. | La radio vuelve a sonar **sola** en menos de ~30 s, sin tocar nada. |
| 9 | Abrir **/radio/** y mirar la ficha del partido (escudos, marcador, patrocinador). | Se ve completa, sin textos cortados ni elementos superpuestos. |
| 10 | Girar el teléfono (horizontal) y volver. | Nada se rompe. |
| 11 | Opinión general: tamaño de botones, claridad, colores. | Anotar lo que se mejoraría. |

## Resultado de la primera prueba real (12/12/2026, iPhone, HTTP en la red de la casa, FFmpeg + Icecast reales)

Hecha por el responsable en su iPhone:

| Punto | Resultado |
|---|---|
| Reproducción, navegación entre secciones, minirreproductor | ✔ |
| Pantalla bloqueada y segundo plano | ✔ |
| Pausa, reanudación y reconexión sola | ✔ |
| Deslizador de volumen | ✘ se movía pero no cambiaba el volumen |
| Pantalla de bloqueo | ✘ sin logo, sin título, sin partido y con botones de ±10 s |

### Correcciones hechas (a volver a comprobar)

- **Volumen:** Safari de iPhone/iPad no deja cambiar el volumen desde una página (lo ignora aunque al leerlo devuelva
  el valor puesto). Ahora en iPhone/iPad **no se muestra el deslizador** y aparece, discreto, «Volumen con los
  botones del teléfono». En computadoras y Android el deslizador sigue y cambia el volumen real (comprobado).
- **Pantalla de bloqueo:** ahora se envían **logo oficial** (PNG cuadrado 180/192/512), título con el **partido y el
  marcador**, «RedDeportiva Radio · campeonato» y categoría/fecha. Se vuelven a enviar **cada vez que el audio
  empieza a sonar**: antes se enviaban una sola vez y, si Safari los descartaba al cargar el audio, no se reponían.
  Solo se ofrecen reproducir/pausa; adelantar, retroceder, anterior y siguiente se anulan, y se informa que es una
  transmisión en directo (sin duración).
- No se agregó ninguna conexión de audio nueva ni nada que corra en segundo plano.

### Para volver a probar

1. Abrir primero **http://192.168.100.131:8140/_pruebas/diagnostico-radio** (página que solo existe en el entorno de
   pruebas) y **sacarle una captura**: dice si Safari ofrece la «Media Session» en HTTP.
2. Abrir **http://192.168.100.131:8140/**, «Escuchar», bloquear la pantalla y mirar: logo, título del partido,
   «RedDeportiva Radio · campeonato», botones.
3. En /radio/: comprobar que no aparece el deslizador y sí el aviso de los botones de volumen.

## ¿Limita algo usar HTTP en lugar de HTTPS?

- **Reproducir, pausar, navegar, pantalla bloqueada, segundo plano y reconexión:** no dependen de HTTPS
  (confirmado en el iPhone real por HTTP).
- **Pantalla de bloqueo (logo, título, botones):** usa la «Media Session» de Safari. Que **faltaran todos** los datos
  y aparecieran los ±10 s **por defecto** es lo que pasa cuando la página no logra aplicar la Media Session. Hay dos
  causas posibles: (a) Safari no la ofrece en HTTP, o (b) los datos se aplicaban antes de tiempo y no se reponían
  (corregido). La página de diagnóstico del punto 1 dice cuál de las dos fue: si muestra «Media Session disponible:
  No», la causa es HTTP y **solo se puede aprobar en HTTPS**.
- Aun con la Media Session funcionando, iOS **puede seguir mostrando ±10 s** por su cuenta en algunos casos; la página
  ya pide que no estén. Si aparecen en HTTPS, tocarlos no cambia de partido ni corta la transmisión.
- **Qué volver a comprobar en HTTPS** (con el servidor de radio real o una vista previa autorizada):
  1. Logo, título del partido y «RedDeportiva Radio · campeonato» en la pantalla de bloqueo y en el Centro de control.
  2. Que el marcador del título se actualice tras un gol (pasado el atraso).
  3. Solo reproducir/pausa (sin ±10 s); pausa y reproducir desde la pantalla de bloqueo y desde auriculares.
  4. Segundo plano 10 min con pantalla bloqueada y reconexión (modo avión 10 s) con audio por HTTPS.
  5. Android (Chrome): notificación con logo, título y solo reproducir/pausa.
- **En el sitio real** todo va por HTTPS (y el audio también). Opciones para una prueba en HTTPS antes de tener el
  servidor real (requieren autorización): vista previa de Cloudflare Pages con datos de PRUEBAS (publicar una rama de
  prueba) o un túnel temporal (expone la PC a internet mientras dura). Recomendado: hacerla con el servidor de radio
  real.

## Segunda prueba (12/12/2026, HTTP): el logo sigue sin aparecer

URLs, tipo `image/png` y medidas comprobados: correctos. Queda **pendiente de verificación mediante HTTPS** (ver
`RADIO_DIAGNOSTICO_FASE3.md` §5: diagnóstico, herramientas y prueba aislada con túnel temporal, que requiere
autorización).

## Prueba por HTTPS (13/12/2026): APROBADA

Con un túnel temporal HTTPS hacia un servidor aislado, el iPhone real mostró en la pantalla de bloqueo el logo
oficial, el partido con el marcador y «RedDeportiva Radio»; adelantar/retroceder aparecen deshabilitados. El
faltante era solo por HTTP local. Detalle en `RADIO_DIAGNOSTICO_FASE3.md` §6. Pendiente: repetirla una vez con el
servidor de radio real (web y audio por HTTPS) antes de anunciar la radio.
