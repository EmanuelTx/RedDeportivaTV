# Radio fase 3: resultados definitivos, aviso de Supabase y seguridad (12/12/2026)

Rama `radio-en-vivo`. Nada de esto está publicado ni aplicado en producción.
**REAL** = FFmpeg 9.0.2 e Icecast 2.5.0 reales en esta computadora. **SIMULADO** = servidor de prueba propio
(`icecast-simulado.mjs`) con FFmpeg real.

## 1. Radio con FFmpeg e Icecast reales

Icecast 2.5.0 instalado desde la fuente oficial (`C:\Program Files\Icecast`), escuchando **solo en 127.0.0.1**
(su configuración se genera en `%LOCALAPPDATA%\RedDeportivaTV-dev\icecast`, con contraseñas al azar fuera del repo).
Comando: `SERVIDOR=icecast node radio/medir-ffmpeg.mjs <modo>`.

| Prueba | Resultado | Tipo |
|---|---|---|
| Calidad 64 / 96 / 128 kbps | 64,0 / 95,9 / 127,9 kbps reales, MP3 44,1 kHz, 0 errores de decodificación | REAL |
| CPU / RAM de FFmpeg | 0,7–1,1 % de un núcleo, ~17 MB | REAL |
| Latencia (oyente entra al empezar) | 64 k: 3,6–3,8 s · 96 k: 2,3–2,4 s · 128 k: 1,7 s | REAL |
| Latencia (oyente entra a mitad de transmisión) | 64 k: **7,8 s** · 96 k: **4,9 s** · 128 k: **7,6 s** | REAL |
| Detección de inicio | la web muestra «al aire» 1,1 s después de que FFmpeg conecta (sin caché; en el sitio real +5–8 s de caché) | REAL |
| FFmpeg se cierra | Icecast lo detecta en 0,3 s; el supervisor lo relanza en 2,3 s; el oyente vuelve a escuchar solo a los 3,3 s | REAL |
| Icecast se cae 12 s | FFmpeg lo detecta en 0,2 s; la web deja de mostrar «al aire» en 0,16 s; al volver, FFmpeg reconecta en 5,8 s y el oyente vuelve a sonar solo a los 8,8 s | REAL |
| Detección de fin | sin fuente, la web deja de mostrar «al aire» en 0,16 s (medido con Icecast real); el paso del reproductor a «terminada» se comprobó con el servidor simulado | REAL + SIMULADO |
| 50 oyentes simultáneos | 50/50 conectados y contados; todos a 95,9 kbps; Icecast 15 % de un núcleo, +10 KB de RAM por oyente | REAL |
| 150 oyentes simultáneos | 150/150; todos a 96,2 kbps; salida 14,4 Mbit/s; Icecast 17 % de un núcleo, RAM 11→12 MB | REAL |
| Estabilidad 60 min | 60,4 min sin cortes; 94,7–96,6 kbps; FFmpeg 17,6→17,9 MB; Icecast 11,4–11,5 MB; CPU 1 % | REAL |
| Estabilidad 60 min | 60,4 min sin cortes; 94,3–97,4 kbps; FFmpeg 17,4→17,7 MB (sin fuga); CPU 1 % | SIMULADO |
| Red congelada (sin cierre) | `-rw_timeout` lo detecta a los 10,1 s; de nuevo al aire a los 25,2 s | SIMULADO (Icecast real no permite congelar a voluntad) |

Conclusión de latencia: el oyente escucha hasta ~8 s tarde. Por eso el **atraso del marcador** pasa de 8 a
**10 s por defecto** (migración, panel y documentación). En PRUEBAS, donde M8 ya estaba aplicada, se cambió
con `ALTER … SET DEFAULT 10` y se actualizó la fila: comprobado predeterminado 10, valor actual 10 y una fila nueva
recibe 10. La migración de radio **no** figura entre las aprobadas para producción, así que en producción se
aplicará ya con 10.

### 1.1 Estabilidad 60 min con Icecast real

Terminada el 12/12/2026 a las 19:19: **sin cortes en 60,4 min**, 117 mediciones cada 30 s, bitrate entre
94,7 y 96,6 kbps, FFmpeg de 17,6 a 17,9 MB (sin fuga de memoria), Icecast estable en 11,4–11,5 MB, CPU de FFmpeg
1 % de promedio (máx. 1,9 %). Mismo resultado que la prueba simulada de 60 min.

Todos los resultados (JSON) quedan guardados en `pruebas/entorno/radio/resultados/`: calidad, latencia (con
ráfaga de 32 y 64 KB, entrando al inicio y a los 15 s), fallas, carga de 150 oyentes y las dos pruebas de 60 min
minuto a minuto. (El archivo de carga guarda la última corrida, la de 150; la de 50 figura en la tabla.)

## 2. Aviso de Supabase («Cached Egress Exceeded»)

### Qué pasó (datos del panel de uso, solo lectura)

| Ciclo | Cached Egress | Egress | Detalle |
|---|---|---|---|
| 10/11 → 10/12 (anterior) | **6,04 GB** de 5 GB | 0,48 GB | **PRUEBAS: 5,56 GB** · Producción: 0,48 GB |
| 10/12 → 10/01 (actual, al 12/12) | 0,14 GB (3 %) | 0,07 GB (1 %) | almacenamiento 0,036 de 1 GB |

- El exceso lo generó el **proyecto de PRUEBAS**, no el sitio público. Los picos (21/11 ≈ 1 GB, 27/11 ≈ 0,9 GB,
  01/12 ≈ 2,1 GB…) coinciden con días de pruebas automáticas.
- **Causa técnica:** el servidor local de pruebas ejecuta la función `/img` sin caché, así que cada prueba que
  abría páginas con fotos las volvía a descargar todas desde Supabase.
- **Hoy (12/12)** producción marcó 116 MB: ~108 MB fueron de esta misma herramienta, usada en modo «producción
  solo lectura» para comparar pantallas (15:48–16:17). Los visitantes reales consumen ~5–15 MB por día.
- **Corrección aplicada (solo herramientas de prueba):** `servidor-local.mjs` guarda las fotos en disco
  (`%LOCALAPPDATA%\RedDeportivaTV-dev\cache-img`), como hace Cloudflare en el sitio real. Comprobado: 1.ª
  descarga 0,76 s, siguientes 5 ms sin tocar Supabase. Solo afecta a rutas `/img/`; «en vivo» y la portada siguen
  sin caché en las pruebas.
- **Seguridad de esa caché (comprobado):** fotos de borradores y originales privados → 404 y no se guardan;
  rutas con nombre de bucket privado o con `..` / `%2F` / `%5C` → 404; la carpeta de caché está fuera del sitio y
  no se sirve; una foto publicada se guarda; una foto **retirada** (Supabase ya no la tiene) se revalida, responde
  404 y **se borra** de la caché. La función `/img` valida la ruta **antes** de mirar la caché y solo lee el bucket
  público, igual que en el sitio real. Las cachés de PRUEBAS y de producción-solo-lectura están separadas.
- **Aviso vigente (revisado el 12/12 a la noche):** sigue el período de gracia hasta el 31/12/2026; la restricción
  solo se aplica si la organización sigue por encima de la cuota. Ciclo actual: Cached Egress 3 %, Egress 1 %.

### Riesgo y restricciones

- Período de gracia hasta el **31/12/2026**. Si el ciclo actual (hasta el 10/01) quedara por encima de la cuota, se
  aplicaría la política de uso justo: Supabase responde **402** a los pedidos de **todos** los proyectos de la
  organización, **incluida producción** → páginas dinámicas, buscador, panel y publicación dejarían de funcionar
  (las fotos ya guardadas por Cloudflare y las páginas estáticas seguirían un tiempo).
- Con el uso real actual (proyección 0,3–0,5 GB/mes de producción) y la caché local en las pruebas, el riesgo es
  **bajo**. Hoy el ciclo está al 3 %.

### Fotos y Cloudflare

- Fotos públicas en producción: 157 grandes (prom. 285 KB, máx. 510 KB), 157 miniaturas (54 KB), 8 portadas
  (230 KB), todas JPEG; 54 MB en total. Originales privados: 43 (9,9 MB). Están **razonablemente optimizadas**.
- Las páginas usan `/img/…` (también `og:image`). Cloudflare **sí** las guarda: `cf-cache-status: HIT`
  comprobado; navegador 5 min; revalidación con Supabase cada 5 min con `If-None-Match` (respuesta 304, casi sin
  consumo).
- Últimas 24 h de producción (registros de Supabase, solo lectura): copias de Cloudflare desde centros de datos
  sin la foto (muchos son robots desde Hong Kong, Ámsterdam, Seattle…): ~20 MB; el robot de **Facebook** pidiendo
  direcciones directas de Supabase de publicaciones viejas: ~4 MB; consultas de datos: casi 0.

### Alternativas gratuitas (propuestas, nada aplicado)

1. **Ya hecho:** caché de fotos en el servidor local de pruebas.
2. No usar el modo «producción solo lectura» con páginas de fotos salvo que haga falta (ahora también usa caché).
3. **Pausar el proyecto de PRUEBAS** cuando no se use (gratis; evita consumos accidentales). Reactivarlo lleva
   unos minutos.
4. Si algún día el tráfico creciera mucho: guardar las fotos públicas en **Cloudflare R2** (10 GB gratis, salida
   sin costo). Es un cambio mayor y **hoy no hace falta**.
5. WebP en lugar de JPEG ahorraría ~25–30 %; **no hace falta** con el consumo actual.

**¿Hace falta pagar algo?** No. Con el uso real, el plan gratuito alcanza con mucho margen.

## 3. Seguridad: fallas de las verificaciones 01–03 (anteriores a la radio)

Se volvieron a ejecutar en PRUEBAS con una copia temporal que solo cambia la sesión de administrador de prueba
(los archivos del repositorio no se tocaron).

| Script | Antes | Con sesión correcta | Fallas restantes |
|---|---|---|---|
| 01 seguridad | 67/89 | 85/89 | 4 |
| 02 coberturas | 42/97 | **97/97** | 0 |
| 03 días | 25/82 | 81/82 | 1 |

### Clasificación

**A. Errores de los scripts de prueba (no son fallas del sitio)**
- **Casi todas (129 de 134):** la sesión de administrador de prueba no declara cómo inició sesión (`amr`). Desde
  el 05/12 (M6) la base exige que el administrador haya entrado **con contraseña** (no con un enlace de
  recuperación). El script se quedó con el formato viejo, así que «el administrador» era tratado como usuario
  común y todas sus acciones fallaban en cascada. Es exactamente la protección funcionando.
- 01 «Funciones SECURITY DEFINER» y «EXECUTE: el visitante / usuario con sesión solo puede usar»: listas
  esperadas desactualizadas. Faltan funciones agregadas después (buscador con sinónimos, agenda, radio).
- 03 «Orden agregadas recientemente»: el script hace todo en una sola transacción, así que el evento y el día
  que edita después tienen la **misma hora**; el empate se resuelve por otro criterio. No es una falla del orden.

**B. Diferencias de datos o configuración**
- 01 «Máximo 2 administradores»: PRUEBAS admite 4 (decisión documentada); producción admite 3. El script espera 2.
- (Fase 2) revisar-publico / revisar-panel: noticia renombrada por una prueba vieja, transmisión apagada y datos de
  días Sub-12/Senior que no existen en PRUEBAS.

**C. Vulnerabilidades reales:** **ninguna encontrada.**

### Los 7 fallos restantes, uno por uno

Con la sesión de administrador corregida quedan 7 filas en falso (5 en 01 y 2 en 03; dos de ellas son las filas
de RESUMEN, que solo cuentan las demás).

| # | Script / prueba | Esperado | Obtenido | Diagnóstico | ¿Corrección real? |
|---|---|---|---|---|---|
| 1 | 01 · RESUMEN | 89 de 89 | 85 de 89 | Cuenta los fallos 2–5. | No |
| 2 | 01 · «Funciones SECURITY DEFINER (con search_path vacío)» | `album_publicado, dia_publico, es_admin, ruta_publicada` | además `escudo_de, radio_registrar, radio_sondear` | **Lista desactualizada.** Son las funciones nuevas de la radio. Todas tienen `search_path` vacío (lo que la prueba exige) y **ni visitantes ni usuarios con sesión pueden ejecutarlas** (comprobado). | No (actualizar la lista) |
| 3 | 01 · «EXECUTE: el visitante solo puede usar» | `album_publicado, dia_publico, normalizar` | además `coincide, formas_extra, terminos_busqueda` | **Lista desactualizada.** Son del buscador con sinónimos (posterior al script). Solo procesan texto y no son llamables por la API (ver abajo). | No (actualizar la lista) |
| 4 | 01 · «EXECUTE: un usuario con sesión solo puede usar» | `album_publicado, dia_publico, es_admin, normalizar, ruta_publicada, ruta_valida, texto_busqueda` | además `clave_equipo, coincide, formas_extra, terminos_busqueda, url_audio_valida` | **Lista desactualizada.** `clave_equipo` y `url_audio_valida` (radio) son de solo texto, sin acceso a datos; las necesitan las reglas de las tablas que usan los administradores. Las otras tres, igual que el punto 3. | No (actualizar la lista) |
| 5 | 01 · «Máximo 2 administradores: un tercero es rechazado» | bloqueado (como máximo 2) | bloqueado (PRUEBAS admite como máximo 4) | **Diferencia de configuración.** El límite sí funciona (el tercero/quinto se rechaza); PRUEBAS admite 4 y producción 3, por decisión. | No (leer el límite de la configuración) |
| 6 | 03 · RESUMEN | 82 de 82 | 81 de 82 | Cuenta el fallo 7. | No |
| 7 | 03 · «Orden "agregadas recientemente": lo último agregado primero» | `prueba-dia-evento` | `prueba-dia-a-2026-11-17` | **Error del script.** Todo corre en una transacción, así que el evento y el día que el script edita después quedan con la **misma hora**; el empate lo decide otro criterio. En uso real cada cambio tiene su propia hora. | No (separar en dos transacciones) |

**Resultado: ninguno de los 7 requiere una corrección del sitio ni de la base.** Los 129 fallos anteriores venían
todos de la sesión de prueba sin `amr` (ver arriba).

### Funciones internas que los visitantes pueden ejecutar

`private.album_publicado`, `private.dia_publico`, `private.coincide`, `private.formas_extra`,
`private.normalizar`, `private.terminos_busqueda`.

- **No se pueden llamar directamente desde internet:** la API solo expone los esquemas `public` y
  `graphql_public`. Comprobado en PRUEBAS **y en producción** (respuesta `PGRST106 Invalid schema: private`).
- Los visitantes **necesitan** el permiso porque las usan, dentro de la base, el buscador (`buscar_entradas`,
  `buscar_coberturas`, que corren con los permisos del visitante) y dos reglas de lectura (fotos de álbumes
  publicados, días públicos). Quitarlo rompería el buscador y las galerías.
- `coincide`, `formas_extra`, `normalizar`, `terminos_busqueda`: solo procesan texto (no leen tablas). Las
  expresiones regulares son fijas; la palabra buscada solo se usa como patrón cuando es un número de 1–2 cifras o
  «fecha+número», así que no admite patrones inyectados.
- `album_publicado`, `dia_publico` (con permisos del dueño): solo responden «sí/no» a «¿este identificador está
  publicado?», algo que ya es público.
- **Riesgo: muy bajo. No se recomienda cambiarlas.**

Las funciones internas de la radio sí se cerraron para visitantes (migración de radio, verificación 05: 79/79).

### Propuesta (no aplicada, espera aprobación)

Actualizar los scripts 01–03: sesión de administrador con `amr` de contraseña, listas de funciones al día, límite
de administradores leído de la configuración, y separar en dos transacciones la prueba de «agregadas
recientemente». Son cambios solo en pruebas; no tocan el sitio.

## 4. iPhone real (12/12/2026, HTTP en la red de la casa, FFmpeg + Icecast reales)

Prueba hecha por el responsable en su iPhone. **Funcionan:** reproducción, navegación entre secciones, pantalla
bloqueada, segundo plano, minirreproductor, pausa, reanudación y reconexión sola.

**Dos detalles encontrados y corregidos** (`js/radio.js`, `css/radio.css`):

1. **Volumen:** Safari de iOS ignora `audio.volume` pero al leerlo devuelve el valor puesto, así que la comprobación
   anterior creía que funcionaba. Ahora iPhone/iPad (también iPadOS, que se presenta como Mac táctil) se detecta por
   el sistema: sin deslizador y con el aviso discreto «Volumen con los botones del teléfono». En computadoras y
   Android el deslizador sigue y cambia el volumen real.
2. **Pantalla de bloqueo (Media Session):** los datos se ponían una sola vez y no se reponían si Safari los
   descartaba al cargar el audio; los escudos se declaraban PNG siendo WebP. Ahora: logo oficial PNG 180/192/512 con
   dirección completa, título con partido y marcador, «RedDeportiva Radio · campeonato», categoría y fecha; se
   reponen en cada `playing`; solo reproducir/pausa; ±10 s, anterior y siguiente anulados; estado «en directo»
   (`setPositionState` sin duración).

**¿Fue por HTTP?** No se puede afirmar todavía. Que faltara **todo** y aparecieran los ±10 s por defecto indica que la
Media Session no se aplicó: o Safari no la ofrece en HTTP, o era el problema de los datos no repuestos (corregido).
La página de pruebas `http://192.168.100.131:8140/_pruebas/diagnostico-radio` lo responde en el propio iPhone. Lo
que hay que repetir en HTTPS está en `RADIO_PRUEBA_IPHONE.md`.

**Pruebas automáticas actualizadas** (`radio/probar-radio.mjs`): metadatos con partido, nombre de la radio y logo
PNG 180/192/512; solo reproducir/pausa; sin adelantar/retroceder; estado en directo; el deslizador cambia el volumen
real; caso «iPhone» (Safari de iOS): sin deslizador, con aviso, sin desborde. Resultado: **Edge 128 OK**, **WebKit
100 OK + 28 N/A** (WebKit en Windows no reproduce audio), 0 fallas. Capturas: `edge|webkit-iphone-aviso-volumen.png`.

**Regresión revisada:** `revisar-solapes.mjs` marcó una vez «tapa YouTube/Instagram…» en /agenda/ a 320 px. Se
repitió con el código anterior (mismo resultado), así que **no lo causó este cambio**: la prueba medía antes de llegar
al final real de la página (la agenda mueve el scroll mientras carga). Al final hay 132 px libres y no se tapa nada.
Se corrigió la prueba para confirmar que está al final antes de medir: 2 corridas seguidas sin fallas.

## 5. Pantalla de bloqueo del iPhone: diagnóstico por HTTP (resuelto en §6)

Segunda prueba del responsable (HTTP en la red de la casa): **el logo sigue sin aparecer**.

| Comprobación | Resultado |
|---|---|
| URLs de las imágenes | Absolutas (`http://192.168.100.131:8140/assets/img/iconos/…png`), responden 200. |
| Tipo MIME | `image/png` en las tres. |
| Medidas reales vs declaradas | 180×180, 192×192 y 512×512: coinciden (iOS solo muestra la imagen si las medidas son válidas). |
| ¿El navegador recibe los metadatos? | Sí en Edge (prueba automática y diagnóstico aislado): título, 3 imágenes y estado «playing». |
| ¿Se pierden durante la reproducción? | No en Edge: se registraron cada 5 s durante 60 s y se mantuvieron. **En Safari de iPhone: falta el informe** (la página de diagnóstico lo envía sola). |
| Diferencia con el sitio real | El servidor local responde `no-store`; el sitio real sirve los PNG con caché normal y por HTTPS. |

**Conclusión provisional:** con URLs, tipo y medidas correctos, y los datos repuestos en cada reproducción, la causa
más probable es que **Safari no aplica la Media Session (o no descarga la imagen) en una página HTTP local**, que
no es un «contexto seguro». No se puede confirmar ni resolver en el entorno local sin HTTPS. **Queda pendiente de
verificación mediante HTTPS.** No se hicieron más cambios en el reproductor para no arriesgar lo que funciona.

### Herramientas preparadas (solo pruebas)

- `http://192.168.100.131:8140/_pruebas/diagnostico-radio`: muestra qué ofrece Safari y, con «Probar pantalla de
  bloqueo (60 s)», reproduce el mismo audio con los mismos datos y registra cada 5 s si Safari los conserva. Los
  resultados llegan solos a `%LOCALAPPDATA%\RedDeportivaTV-dev\radio-pruebas\informes-celular.jsonl`.
- `pruebas/entorno/radio/servidor-diagnostico.mjs` (puerto 8145, solo 127.0.0.1): servidor **aislado** que sirve
  únicamente esa página, los 3 PNG y el audio de prueba (el sitio, el panel, la API y todo lo demás: 404,
  comprobado). Pensado para exponerlo **temporalmente** por HTTPS.

### Prueba aislada por HTTPS (evaluada; requiere autorización)

| Opción | Costo | Qué implica | Evaluación |
|---|---|---|---|
| **Túnel rápido de Cloudflare** (`cloudflared tunnel --url http://127.0.0.1:8145`) | Gratis, sin cuenta | Descargar `cloudflared-windows-amd64.exe` 2026.12.0 (53 MB, GitHub oficial de Cloudflare). Da una dirección `https://<azar>.trycloudflare.com` mientras está abierto. Expone a internet **solo** el servidor aislado, unos minutos. | **Recomendada.** No publica el sitio, no toca DNS ni producción, se cierra con Ctrl+C. |
| Certificado local (mkcert) | Gratis | Instalar y **confiar** un certificado raíz en el iPhone (Ajustes → General → Información → Confianza). | No recomendada: cambia la seguridad del teléfono. |
| Vista previa de Cloudflare Pages | Gratis | Publicar una rama de prueba en `*.pages.dev`. | Descartada: es publicar, y el audio igual necesitaría HTTPS. |
| Servidor de radio real (VPS) | Pago | Prueba definitiva con todo en HTTPS. | La verificación final, cuando se contrate. |

Pasos con el túnel (si se autoriza): iniciar `servidor-diagnostico.mjs`, abrir el túnel, abrir en Safari la
dirección `https://…trycloudflare.com/`, tocar «Probar pantalla de bloqueo», bloquear y mirar; leer el informe;
cerrar túnel y servidor. Si con HTTPS aparece el logo, el problema queda confirmado como «solo HTTP local» y el sitio
real (HTTPS) no lo tendrá.

## 6. Pantalla de bloqueo por HTTPS: APROBADA (13/12/2026, iPhone real)

Prueba aislada por HTTPS autorizada por el responsable: túnel temporal de Cloudflare (`cloudflared` 2026.12.0,
huella SHA-256 comprobada contra la publicada por Cloudflare) hacia `servidor-diagnostico.mjs`, que solo exponía
la página de diagnóstico, los 3 PNG del logo y el audio de prueba de Icecast real (sitio, panel y API: 404,
comprobado por la dirección pública). Sin cuenta de Cloudflare, sin DNS, sin producción, sin base de datos.

**Resultado en el iPhone real (iOS 18.7, Safari), confirmado por el responsable con captura:** aparecen el **logo
oficial de RedDeportivaTV**, el **título del partido con el marcador** y **«RedDeportiva Radio»**. Los botones de
adelantar y retroceder aparecen **deshabilitados** (iOS los dibuja igual, pero no se pueden usar).

Informes recibidos del iPhone por HTTPS: contexto seguro **sí**, Media Session **sí**, MediaMetadata **sí**,
setPositionState **sí**, los 3 PNG con 200, `image/png` y medidas correctas. El registro de 60 s con la pantalla
bloqueada no llegó (Safari suspende los temporizadores de la página con el teléfono bloqueado; no afecta al audio).

**Conclusión:** el logo faltaba **solo por usar HTTP local**. Con HTTPS, como será el sitio real, funciona. Por HTTP
Safari no completa la pantalla de bloqueo aunque los datos sean correctos.

**Reproductor completo alineado con lo aprobado** (`js/radio.js`): mismos 3 PNG (180/192/512, `image/png`, URL
completa), datos repuestos en cada `playing`, estado «en directo» (`setPositionState` sin duración) y **solo
play/pausa**: además de adelantar, retroceder, anterior y siguiente, ahora tampoco se registra `stop` (el diagnóstico
aprobado no lo tenía; iOS no muestra ese botón y el reproductor se sigue cerrando con su propio botón).
`probar-radio.mjs` comprueba exactamente esa configuración: Edge **128 OK, 0 fallas**.

Cierre: túnel, servidor aislado, Icecast y FFmpeg detenidos (la dirección del túnel ya responde 530); configuración
de PRUEBAS restaurada (`habilitada=false`, audio y estado en `127.0.0.1:8150`, atraso 10).

**Requisito para producción:** la web **y el audio** tienen que servirse por HTTPS (el audio por Caddy en el servidor
de radio). Repetir una vez la pantalla de bloqueo con el servidor real antes de anunciar la radio.
