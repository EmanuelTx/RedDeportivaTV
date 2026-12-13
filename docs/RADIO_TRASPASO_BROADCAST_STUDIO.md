# Traspaso técnico: integración de RedDeportiva Radio en RDTV Broadcast Studio

Documento de arranque para la sesión que implemente la radio dentro de Broadcast Studio (BS).
La referencia detallada de la API es `RADIO_API_BROADCAST_STUDIO.md`; este documento dice **qué hacer, en qué
orden, con qué límites y cómo se da por terminado**.

Estado al 13/12/2026: **etapa de la web cerrada**. Web, panel y API listos en la rama `radio-en-vivo` del sitio
(sin publicar). Probado con FFmpeg 9.0.2 e Icecast 2.5.0 reales en la PC de desarrollo y en un iPhone real:
reproducción, segundo plano, pausa y reconexión por la red de la casa (HTTP), y pantalla de bloqueo con logo,
partido y marcador **por HTTPS** (aprobada; `RADIO_DIAGNOSTICO_FASE3.md` §6). BS 1.8.0 **no se tocó**.

## 0. Antes de empezar (condiciones obligatorias)

1. **Autorización expresa del responsable** para cambiar la regla de `CLAUDE.md` de BS «No tocar la web
   lareddeportivatv.com ni su base de datos», y solo en esta forma: BS puede llamar a `/api/radio/control` con su
   clave de radio. Nunca a Supabase ni al panel.
2. La web con la radio tiene que estar publicada (o usar el entorno local de pruebas, §5). Hasta entonces BS se
   prueba **solo** contra `http://localhost:8140` (base de PRUEBAS).
3. Servidor de radio (VPS con Icecast + Caddy HTTPS) contratado por el responsable. Sin él, se prueba contra el
   Icecast local (`pruebas/entorno/radio/icecast-local.mjs`).
4. Seguir las reglas propias de BS: `dist/` solo ZIP vigentes, una sola `instalacion-activa/`, `recursos-vmix/` fijo,
   publicación con `publicar.mjs`, Node ≥ 20 sin dependencias nuevas.

## 1. Qué tiene que hacer BS (y nada más)

| Pieza | Qué hace | Dónde engancha en BS |
|---|---|---|
| **Codificador** | Lanza FFmpeg con el comando probado (API §5.1), lo vigila y lo relanza (supervisor 2→4→8→15 s, vuelve a 2 s tras 60 s estable). Reconoce las fallas por su mensaje (API §5.2): 401 = contraseña mala → no reintentar; dispositivo inexistente → no reintentar; el resto → reintentar. | Módulo nuevo `servidor/radio.mjs`. Cerrar FFmpeg al cerrar BS (`cerrar.mjs`). |
| **Cliente de la API** | `habilitar` al empezar/terminar, `marcador`, `reloj`, `partido`, `latido` cada 60 s. Solo el último pendiente por acción; tiempo de espera 8 s; errores según API §3.4. **Nunca detiene FFmpeg por un error de la API.** | Mismo módulo. El esqueleto está en API §9. |
| **Marcador** | Reenvía el marcador que BS ya lee de vMix (`integracion.mjs`, `#eventoMarcador`). Mandar solo cuando cambia. El atraso para la web lo aplica el servidor (10 s por defecto). | Escuchar el evento de marcador existente; no cambiar cómo se lee. |
| **Credenciales** | Dos secretos distintos: la clave de la API (se crea en el panel, Radio → Claves) y la contraseña de emisión de Icecast. Guardarlas con `guardarCredencial` (Administrador de credenciales de Windows), nunca en archivos ni en registros. | `proteccion-windows.mjs` (ya existe). |
| **Interfaz** | Un bloque «Radio» con: interruptor Emitir/Detener, dispositivo de audio, calidad (96 kbps recomendado), estado (API §5.4) y último error en palabras simples. | Panel de BS (`publico/`). |

Fuera de alcance: cambiar la lectura de vMix, OCR, nuevas fuentes de audio, estadísticas propias (ya las guarda la
web), reproducir la radio dentro de BS.

## 2. Orden de trabajo recomendado

1. Leer `RADIO_API_BROADCAST_STUDIO.md` completo.
2. Codificador solo (sin API): emitir al Icecast local, matar FFmpeg, apagar Icecast 12 s, contraseña mala,
   dispositivo inexistente. Comparar con los tiempos medidos (§4).
3. Cliente de la API contra `localhost:8140` (PRUEBAS) con una clave de prueba.
4. Unir: marcador de vMix (o `simulador-vmix.mjs`) → web.
5. Interfaz y textos.
6. Prueba completa con vMix real (pendiente: confirmar la salida de audio de vMix, API §6).

## 3. Criterios de aceptación

- [ ] Inicio: la web pasa a «En vivo» en menos de 10 s; el panel muestra el latido.
- [ ] Gol en vMix: la web lo muestra pasado el atraso (10 s), nunca antes.
- [ ] FFmpeg cerrado a mano: vuelve solo en ~2–3 s; el oyente vuelve a escuchar solo.
- [ ] Icecast caído 12 s: «Reconectando» y vuelta sola.
- [ ] Sin Internet: la radio local sigue; la API reintenta solo el último cambio; al volver, se sincroniza.
- [ ] Clave revocada en el panel: «Web: clave inválida» y el audio **sigue**.
- [ ] Contraseña de Icecast mala: aviso claro y **sin** reintentos.
- [ ] Dispositivo inexistente: aviso claro y **sin** reintentos.
- [ ] Detener: `habilitar false` → la web muestra «La transmisión terminó» enseguida; FFmpeg cerrado.
- [ ] Cerrar BS: no quedan procesos FFmpeg.
- [ ] Ningún secreto en archivos, registros ni capturas.
- [ ] CPU de FFmpeg en la PC de vMix con YouTube transmitiendo: anotar (en pruebas: ~1 % de un núcleo).

## 4. Valores de referencia medidos (para comparar)

| Medición | Valor |
|---|---|
| Calidad 64 / 96 / 128 kbps | 64,0 / 95,9 / 127,9 kbps reales |
| CPU / RAM de FFmpeg | ~1 % de un núcleo, ~18 MB, estable 60 min |
| Atraso hasta el oyente | 2–5 s al entrar al inicio; hasta ~8 s al entrar a mitad (por eso 10 s de atraso del marcador) |
| FFmpeg cerrado | relanzado en 2,3 s; oyente de vuelta en 3,3 s |
| Icecast caído 12 s | FFmpeg reconecta 5,8 s después de que vuelve; oyente de vuelta en 8,8 s |
| 150 oyentes en un Icecast | 14,4 Mbit/s de salida, 17 % de un núcleo, 12 MB |

## 4.1 Lo que BS NO debe cambiar (aprobado en iPhone real)

- La pantalla de bloqueo del celular la arma la **web**, no BS. BS solo aporta los datos (partido y marcador con
  `partido` y `marcador`); la web los muestra en la pantalla de bloqueo pasado el atraso.
- Configuración aprobada en `js/radio.js` y comprobada por `probar-radio.mjs`: logo PNG 180/192/512 con URL
  completa, datos repuestos en cada `playing`, solo play/pausa, en directo sin duración. No tocarla.
- **Funciona solo por HTTPS** (por HTTP Safari no muestra el logo). La dirección de audio que se carga en el panel
  (Radio → audio) tiene que ser `https://radio.<dominio>/vivo` (Caddy). La conexión de FFmpeg a Icecast puede ir
  aparte (API §5.1); no cambia lo que ve el oyente.
- Campos de `partido` cortos y limpios: el título de la pantalla de bloqueo es «Local 2–1 Visitante» y el
  segundo renglón «RedDeportiva Radio · campeonato».

## 5. Entorno de pruebas listo para usar (PC de desarrollo)

En `WEB REDDEPORTIVA/pruebas/entorno`:

```powershell
node servidor-local.mjs                       # la web en http://localhost:8140 (base de PRUEBAS)
```
```powershell
node radio/icecast-local.mjs                  # Icecast REAL en 127.0.0.1:8000 (contraseña en la carpeta privada)
```

Panel local → Radio: audio `http://127.0.0.1:8000/vivo`, estado `http://127.0.0.1:8000/status-json.xsl`, crear una
clave de prueba. En BS: API `http://localhost:8140/api/radio/control`.

Mediciones automáticas de FFmpeg (sirven para comparar el comportamiento de BS):
`SERVIDOR=icecast node radio/medir-ffmpeg.mjs calidad|latencia|fallas|larga|carga`.

## 6. Pendientes que no son de BS

- Contratar el VPS (recomendado OVH VPS-1; ver `RADIO_COSTOS.md`), DNS `radio.<dominio>`, Caddy con HTTPS.
- Publicar la web con la radio (requiere aprobación; la migración M8 aún no está en producción).
- Pasada final del iPhone con el servidor real (pantalla de bloqueo ya aprobada por HTTPS en prueba aislada).
- Confirmar con vMix real qué salida de audio usar (API §6).
