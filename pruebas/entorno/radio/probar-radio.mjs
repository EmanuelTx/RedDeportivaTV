// Pruebas SIMULADAS del reproductor de RedDeportiva Radio (sin vMix, sin FFmpeg, sin Icecast real).
// Requiere: node radio/icecast-simulado.mjs --generador   (puerto 8150)
//           node servidor-local.mjs                       (puerto 8140)
//   node radio/probar-radio.mjs            → computadora y celular (Edge)
//   MOTOR=webkit node radio/probar-radio.mjs
// El estado de /api/en-vivo se simula en el navegador (route) para probar cada caso; el audio es REAL
// (sale del servidor simulado). Estas pruebas NO demuestran que funcione con vMix.
import fs from "node:fs";
import path from "node:path";
import { abrir, BASE, protegerContexto } from "../navegador.mjs";

const RADIO = "http://127.0.0.1:8150";
const MOTOR = process.env.MOTOR || "edge";
const CAPTURAS = path.join(process.env.LOCALAPPDATA || ".", "RedDeportivaTV-dev", "capturas", "radio");
fs.mkdirSync(CAPTURAS, { recursive: true });

let fallas = 0;
// WebKit de Playwright en Windows no reproduce audio de verdad (no avanza, no corta la descarga, sin
// Media Session): esas comprobaciones NO APLICAN ahí y se verifican en un iPhone real.
const MEDIA_REAL = MOTOR !== "webkit";
const media = (cond, texto, extra = "") => { if (MEDIA_REAL) ok(cond, texto, extra); else console.log(`N/A   [${MOTOR}] ${texto} — WebKit de Windows no reproduce audio real`); };
const ok = (cond, texto, extra = "") => { console.log(`${cond ? "OK   " : "FALLA"} [${MOTOR}] ${texto}${extra ? " — " + extra : ""}`); if (!cond) fallas++; };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const control = (a) => fetch(RADIO + "/_control/" + a, { method: "POST" }).then((r) => r.json());
const oyentes = async () => { const j = await (await fetch(RADIO + "/status-json.xsl")).json(); return j.icestats.source ? j.icestats.source.listeners : -1; };
async function hasta(fn, ms = 8000, paso = 200) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await esperar(paso); } return false; }

const AL_AIRE = {
  habilitada: true, al_aire: true, servidor: "ok", audio_url: RADIO + "/vivo", calidad_kbps: 96, inicio: new Date().toISOString(), oyentes: 3,
  titulo: null, campeonato: "Torneo Integración de la Plaza", categoria: "Libre", jornada: "Fecha 7",
  local: "Libre Sport Caaguazú", visitante: "San Luis", escudo_local: null, escudo_visitante: null,
  marcador: [2, 1], periodo: "2T", reloj: { segundos: 1200, desde: new Date(Date.now() - 65000).toISOString() },
  video_url: null,          // el servidor solo manda video si la transmisión de YouTube está en vivo
  patrocinadores: [{ nombre: "Comercial Ejemplo", logo: null, enlace: "https://example.com", exclusivo: true }], actualizado_en: new Date().toISOString()
};
const VIDEO = { titulo: "Área 4 · Cancha principal", url: "https://www.youtube.com/watch?v=iCsUq6GlX0Y", id: "iCsUq6GlX0Y" };
const CON_VIDEO = { ...AL_AIRE, video_url: VIDEO.url };
const SIN_AUDIO = { habilitada: true, al_aire: false, servidor: "ok" };          // prendida pero sin audio (corte)
const FIN = { habilitada: false, al_aire: false, motivo: "desactivada" };          // apagada a propósito

async function caso(movil) {
  const etiqueta = movil ? "celular" : "computadora";
  const { contexto, cerrar } = await abrir({ movil });
  let estadoApi = { en_vivo: [], radio: FIN };
  let pedidosAudio = 0;
  await contexto.route("**/api/en-vivo", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...estadoApi, ahora: new Date().toISOString() }) }));
  contexto.on("request", (q) => { if (q.url().startsWith(RADIO + "/vivo")) pedidosAudio++; });
  // Registra qué botones pide la página para la pantalla de bloqueo (los navegadores no permiten leerlos).
  await contexto.addInitScript(() => {
    window.__acciones = {}; window.__posicion = null;
    const ms = navigator.mediaSession;
    if (!ms) return;
    const orig = ms.setActionHandler.bind(ms);
    ms.setActionHandler = (n, fn) => { window.__acciones[n] = !!fn; return orig(n, fn); };
    if (ms.setPositionState) { const op = ms.setPositionState.bind(ms); ms.setPositionState = (e) => { window.__posicion = e ? e.duration : null; try { return op(e); } catch (x) { window.__posicion = "error"; } }; }
  });
  const p = await contexto.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  const radio = () => p.evaluate(() => {
    const a = document.querySelector("audio");
    return { fase: window.RDTVRadio && window.RDTVRadio.estado().fase, t: a ? a.currentTime : -1, pausado: a ? a.paused : null, audios: document.querySelectorAll("audio").length };
  });

  /* 1. Sin emisión */
  await control("iniciar");
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.waitForSelector("#aire:not([hidden])", { timeout: 8000 }).catch(() => {});
  const textoAire = await p.locator("#aire").innerText().catch(() => "");
  ok(/No estamos al aire/i.test(textoAire), `${etiqueta}: sin emisión → «No estamos al aire»`);
  ok(await p.locator("[data-radio-escuchar]").count() === 0, `${etiqueta}: sin emisión no hay botón Escuchar ni «en vivo»`);
  ok(pedidosAudio === 0, `${etiqueta}: no se descarga audio sin que la persona lo pida`);
  ok(await p.locator("#rdtv-radio").count() === 0, `${etiqueta}: sin reproductor flotante`);

  /* 1b. Radio y video son independientes */
  const portada = async (estado) => { estadoApi = estado; await p.reload({ waitUntil: "networkidle" }); await esperar(400); };
  await portada({ en_vivo: [VIDEO], radio: FIN });
  ok(await p.locator(".envivo .envivo__boton").count() === 1 && await p.locator(".envivo__boton--oir").count() === 0 && await p.locator("[data-radio-escuchar]").count() === 0,
    `${etiqueta}: solo video → solo «Ver»`);
  await portada({ en_vivo: [VIDEO], radio: CON_VIDEO });
  ok(await p.locator(".envivo .envivo__boton").count() === 2 && await p.locator(".envivo__boton--oir").count() === 1, `${etiqueta}: video y radio → «Ver» y «Escuchar»`);
  await p.screenshot({ path: path.join(CAPTURAS, `${MOTOR}-${etiqueta}-portada-video-y-radio.png`) });
  await portada({ en_vivo: [VIDEO], radio: SIN_AUDIO });
  ok(await p.locator(".envivo .envivo__boton").count() === 1 && await p.locator(".envivo__boton--oir").count() === 0, `${etiqueta}: la radio se cae → el video sigue igual`);
  await portada({ en_vivo: [], radio: SIN_AUDIO });
  ok(/No estamos al aire/i.test(await p.locator("#aire").innerText()), `${etiqueta}: radio prendida sin audio y sin video → «No estamos al aire»`);

  /* 1c. Atraso del marcador: un gol recién cargado no se ve antes de escucharlo */
  await portada({ en_vivo: [], radio: { ...AL_AIRE, marcador: [3, 1], cambio: { en: new Date().toISOString(), previo: [2, 1] }, retraso: 6 } });
  const goles = () => p.locator("#aire .aire__goles").innerText().then((t) => t.replace(/\s+/g, ""));
  ok(await goles() === "2–1", `${etiqueta}: durante el atraso se ve el marcador anterior`, await goles());
  ok(await hasta(async () => (await goles()) === "3–1", 9000), `${etiqueta}: pasado el atraso aparece el gol`, await goles());

  /* 2. Solo radio → solo Escuchar */
  estadoApi = { en_vivo: [], radio: AL_AIRE };
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForSelector("#aire.aire--vivo", { timeout: 8000 });
  ok(await p.locator("#aire .aire__opcion--ver").count() === 0 && await p.locator("#aire .aire__opcion--oir").count() === 1, `${etiqueta}: solo radio → solo «Escuchar en vivo»`);
  await p.screenshot({ path: path.join(CAPTURAS, `${MOTOR}-${etiqueta}-portada-al-aire.png`) });
  await p.locator("#aire .aire__opcion--oir").click();
  const sono = await hasta(async () => (await radio()).fase === "sonando", 10000);
  ok(sono, `${etiqueta}: tocar Escuchar → suena`, JSON.stringify(await radio()));
  const t1 = (await radio()).t; await esperar(1500); const t2 = (await radio()).t;
  media(t2 > t1, `${etiqueta}: el audio avanza`, `${t1.toFixed(2)} → ${t2.toFixed(2)}`);
  ok(await oyentes() === 1, `${etiqueta}: el servidor ve 1 oyente`);
  await p.locator("#aire .aire__opcion--oir").click();   // segundo toque: no duplica
  await esperar(1500);
  ok(await oyentes() === 1 && (await radio()).audios === 1, `${etiqueta}: tocar dos veces no duplica la conexión`);
  ok(await p.locator(".rr-mini").isVisible(), `${etiqueta}: aparece el minirreproductor`);
  const meta = await p.evaluate(() => navigator.mediaSession && navigator.mediaSession.metadata ? navigator.mediaSession.metadata.title : null);
  media(meta && meta.includes("Libre Sport") && meta.includes("2–1"), `${etiqueta}: pantalla de bloqueo con partido y marcador`, String(meta));
  const sesion = await p.evaluate(() => { const m = navigator.mediaSession && navigator.mediaSession.metadata; return m ? { artist: m.artist, album: m.album, arte: m.artwork.map((a) => a.src + " " + a.sizes + " " + a.type), acciones: window.__acciones, posicion: String(window.__posicion) } : null; });
  media(sesion && /^RedDeportiva Radio/.test(sesion.artist), `${etiqueta}: pantalla de bloqueo con el nombre de la radio`, sesion && sesion.artist);
  media(sesion && sesion.arte.length === 3 && sesion.arte.every((a) => /^https?:\/\/[^ ]+\/assets\/img\/iconos\/[^ ]+\.png \d+x\d+ image\/png$/.test(a)) && sesion.arte.some((a) => a.includes("512x512")), `${etiqueta}: logo oficial en PNG (180/192/512, dirección completa)`);
  media(sesion && sesion.acciones.play === true && sesion.acciones.pause === true, `${etiqueta}: pantalla de bloqueo con reproducir y pausa`);
  media(sesion && ["stop", "seekbackward", "seekforward", "seekto", "previoustrack", "nexttrack"].every((n) => sesion.acciones[n] === false), `${etiqueta}: solo play/pausa, igual que el diagnóstico aprobado por HTTPS`, sesion && JSON.stringify(sesion.acciones));
  media(sesion && sesion.posicion === "Infinity", `${etiqueta}: se informa transmisión en directo (sin duración)`, sesion && sesion.posicion);
  await p.screenshot({ path: path.join(CAPTURAS, `${MOTOR}-${etiqueta}-mini.png`) });

  /* 3. Pausa: corta la descarga; reanudar vuelve al directo */
  await p.locator(".rr-mini [data-rr-accion='alternar']").click();
  await hasta(async () => (await oyentes()) === 0, 5000);
  ok((await radio()).fase === "pausada", `${etiqueta}: pausa`);
  media(await oyentes() === 0, `${etiqueta}: pausa → sin descarga (0 oyentes en el servidor)`);
  await p.locator(".rr-mini [data-rr-accion='alternar']").click();
  ok(await hasta(async () => (await radio()).fase === "sonando", 10000) && (!MEDIA_REAL || await oyentes() === 1), `${etiqueta}: reanudar → vuelve a sonar`);

  /* 4. Navegación continua */
  await p.evaluate(() => { window.__sinRecargar = 1; });
  const tAntes = (await radio()).t;
  const destinos = movil ? [".inferior a[href='/noticias']", ".inferior a[href='/coberturas']", ".inferior a[href='/']"]
    : [".lado a[href='/noticias']", ".lado a[href='/agenda/']", ".lado a[href='/coberturas']", ".lado a[href='/']"];
  for (const sel of destinos) {
    const href = await p.locator(sel).first().getAttribute("href");
    await p.locator(sel).first().click();
    await p.waitForFunction((h) => location.pathname === new URL(h, location.href).pathname && !document.documentElement.classList.contains("radio-navegando"), href, { timeout: 15000 });
    await esperar(600);
    const r = await radio();
    const sigue = await p.evaluate(() => window.__sinRecargar === 1);
    ok(sigue && r.fase === "sonando" && !r.pausado && r.audios === 1, `${etiqueta}: ir a ${href} sin cortar el audio`, JSON.stringify(r));
  }
  media((await radio()).t > tAntes, `${etiqueta}: el audio siguió avanzando durante la navegación`);
  media(await oyentes() === 1, `${etiqueta}: sigue habiendo UNA sola conexión`);
  await p.goBack(); await esperar(1500);
  ok((await radio()).fase === "sonando" && await p.evaluate(() => window.__sinRecargar === 1), `${etiqueta}: «Atrás» del navegador sin cortar el audio`);
  // Menú y buscador siguen funcionando después de navegar
  if (movil) {
    await p.locator("#navToggle").click();
    ok(await p.locator("#navToggle").getAttribute("aria-expanded") === "true", `${etiqueta}: el menú se abre tras navegar`);
    await p.keyboard.press("Escape");
  }
  await p.fill("#qArriba", "san luis"); await p.press("#qArriba", "Enter");
  await p.waitForFunction(() => location.pathname === "/coberturas" && location.search.includes("q="), null, { timeout: 15000 });
  await esperar(500);
  ok((await radio()).fase === "sonando" && await p.evaluate(() => window.__sinRecargar === 1), `${etiqueta}: búsqueda sin cortar el audio`);

  /* 5. Hoja desplegada */
  await p.locator(".rr-mini__info").click();
  ok(await p.locator(".rr-hoja").isVisible(), `${etiqueta}: el reproductor se despliega`);
  const hoja = await p.locator(".rr-hoja").innerText();
  ok(/Libre Sport/i.test(hoja) && /San Luis/i.test(hoja) && /2\s*–\s*1/.test(hoja), `${etiqueta}: muestra equipos y marcador`);
  ok(/2T · \d\d:\d\d/.test(hoja), `${etiqueta}: muestra el tiempo de partido`);
  ok(/96 kbps/.test(hoja) && /MB por hora/.test(hoja), `${etiqueta}: indicador de ahorro de datos`);
  ok(/Presentado por/i.test(hoja) && /Comercial Ejemplo/.test(hoja), `${etiqueta}: patrocinador exclusivo`);
  ok(await p.locator(".rr-hoja [data-rr='video']").isHidden(), `${etiqueta}: sin video en vivo no ofrece «Ver con video»`);
  // Volumen: en iPhone/iPad no se puede cambiar desde la página (se oculta y se indica usar los botones).
  const esIOS = await p.evaluate(() => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
  const deslizador = p.locator(".rr-hoja [data-rr='volumen-caja']"), aviso = p.locator(".rr-hoja [data-rr='volumen-aviso']");
  if (esIOS) {
    ok(await deslizador.isHidden() && await aviso.isVisible() && /botones del teléfono/.test(await aviso.innerText()), `${etiqueta}: iPhone/iPad → sin deslizador y con aviso de botones de volumen`);
  } else {
    ok(await deslizador.isVisible() && await aviso.isHidden(), `${etiqueta}: deslizador de volumen visible, sin aviso de iPhone`);
    await p.locator(".rr-hoja [data-rr='volumen']").fill("40");
    media(Math.abs(await p.evaluate(() => document.querySelector("audio").volume) - 0.4) < 0.01, `${etiqueta}: el deslizador cambia el volumen real del audio`);
    await p.locator(".rr-hoja [data-rr='volumen']").fill("100");
  }
  await p.screenshot({ path: path.join(CAPTURAS, `${MOTOR}-${etiqueta}-hoja.png`) });
  await p.keyboard.press("Escape");
  ok(await p.locator(".rr-hoja").isHidden(), `${etiqueta}: Escape minimiza`);

  /* 6. Corte de conexión con el servidor → reconexión automática */
  await control("cortar-oyentes");
  media(await hasta(async () => (await radio()).fase !== "sonando", 6000), `${etiqueta}: detecta el corte`);
  media(await hasta(async () => (await radio()).fase === "sonando" && (await oyentes()) === 1, 20000), `${etiqueta}: se reconecta sola`, JSON.stringify(await radio()));

  /* 7. Sin Internet → espera; vuelve Internet → reconecta */
  await contexto.setOffline(true);
  ok(await hasta(async () => ["sin-red", "reconectando"].includes((await radio()).fase), 8000), `${etiqueta}: sin Internet lo informa`, (await radio()).fase);
  await contexto.setOffline(false);
  ok(await hasta(async () => (await radio()).fase === "sonando", 30000), `${etiqueta}: vuelve Internet → suena`);

  /* 8. Recarga de la página: reproductor en pausa (el navegador no deja sonar solo) */
  await p.reload({ waitUntil: "networkidle" });
  ok(await hasta(async () => (await radio()).fase === "bloqueada", 8000), `${etiqueta}: tras recargar, el reproductor sigue (tocar ▶)`);
  media(await oyentes() === 0, `${etiqueta}: tras recargar no queda una conexión vieja`);
  await p.locator(".rr-mini [data-rr-accion='alternar']").click();
  ok(await hasta(async () => (await radio()).fase === "sonando", 10000), `${etiqueta}: ▶ reanuda`);

  /* 9. Fin de la emisión: el operador apaga la radio → «terminó», sin reintentos */
  estadoApi = { en_vivo: [], radio: FIN };
  await control("detener");
  ok(await hasta(async () => (await radio()).fase === "terminada", 40000), `${etiqueta}: fin de la emisión → «La transmisión terminó»`, (await radio()).fase);
  const antes = pedidosAudio; await esperar(4000);
  ok(pedidosAudio === antes, `${etiqueta}: terminada no sigue pidiendo audio`);
  await p.screenshot({ path: path.join(CAPTURAS, `${MOTOR}-${etiqueta}-terminada.png`) });

  /* 10. /radio/ con video en vivo: «Ver con video» pausa la radio (nunca audio y video a la vez) */
  await control("iniciar");
  estadoApi = { en_vivo: [VIDEO], radio: CON_VIDEO };
  await p.goto(BASE + "/radio/", { waitUntil: "networkidle" });
  await p.locator("[data-radio-pagina] [data-rr-accion='alternar']").click();
  ok(await hasta(async () => (await radio()).fase === "sonando", 10000), `${etiqueta}: /radio/ → suena desde la página`);
  ok(await p.locator(".rr-mini").isHidden(), `${etiqueta}: en /radio/ no se duplica la barra flotante`);
  await p.screenshot({ path: path.join(CAPTURAS, `${MOTOR}-${etiqueta}-pagina-radio.png`), fullPage: true });
  const botonVideo = p.locator("[data-rr-accion='video']:visible").first();
  ok(await hasta(async () => (await botonVideo.count()) === 1, 8000), `${etiqueta}: con video en vivo ofrece «Ver con video»`);
  const [pestana] = await Promise.all([contexto.waitForEvent("page", { timeout: 8000 }).catch(() => null), botonVideo.click()]);
  if (pestana) await pestana.close();
  ok(await hasta(async () => (await radio()).fase === "pausada", 5000), `${etiqueta}: abrir el video pausa la radio`, (await radio()).fase);
  await p.locator("[data-radio-pagina] [data-rr-accion='alternar']").click();
  ok(await hasta(async () => (await radio()).fase === "sonando", 10000), `${etiqueta}: ▶ vuelve a la radio`);

  /* 11. Corte del codificador o del servidor: sigue intentando y vuelve SOLA */
  await control("detener");                   // el servidor deja de emitir…
  estadoApi = { en_vivo: [VIDEO], radio: SIN_AUDIO };   // …y el sitio lo confirma (la radio sigue prendida)
  ok(await hasta(async () => ["reconectando", "conectando"].includes((await radio()).fase), 8000), `${etiqueta}: corte → «Reconectando…»`);
  await esperar(12000);
  ok(["reconectando", "conectando"].includes((await radio()).fase), `${etiqueta}: a los 12 s sigue intentando (no abandona)`, (await radio()).fase);
  await control("iniciar"); estadoApi = { en_vivo: [VIDEO], radio: CON_VIDEO };
  ok(await hasta(async () => (await radio()).fase === "sonando", 15000), `${etiqueta}: vuelve el audio → suena sin tocar nada`, (await radio()).fase);
  await control("detener"); estadoApi = { en_vivo: [VIDEO], radio: FIN };   // el operador apaga la radio
  ok(await hasta(async () => (await radio()).fase === "terminada", 20000), `${etiqueta}: radio apagada → «La transmisión terminó»`, (await radio()).fase);

  /* 12. Cerrar */
  await control("iniciar");
  await p.locator("[data-radio-pagina]").isVisible();
  await p.goto(BASE + "/noticias", { waitUntil: "networkidle" });
  if (await p.locator(".rr-mini").count()) {
    await p.locator(".rr-mini [data-rr-accion='cerrar']").click();
    ok(await p.locator("#rdtv-radio").isHidden(), `${etiqueta}: cerrar quita el reproductor`);
  }
  const desborde = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(desborde <= 0, `${etiqueta}: sin desborde horizontal`, desborde + "px");
  ok(errores.length === 0, `${etiqueta}: sin errores de JavaScript`, errores.slice(0, 3).join(" | "));
  await cerrar();
}

/* iPhone (Safari de iOS se presenta así): el volumen no se puede cambiar desde la página → sin deslizador y con
   aviso de usar los botones del teléfono. Solo comprueba la interfaz; el audio real en iPhone lo prueba una persona. */
async function casoIPhone() {
  const { navegador, cerrar } = await abrir({ movil: true });
  const c = await navegador.newContext({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, ...(MOTOR !== "webkit" ? { isMobile: true } : {})
  });
  await protegerContexto(c);
  await c.route(/\/rest\/v1\/rpc\/en_vivo_publico/, (r) => r.abort());
  await c.route("**/api/en-vivo", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ en_vivo: [], radio: AL_AIRE, ahora: new Date().toISOString() }) }));
  const p = await c.newPage();
  const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.goto(BASE + "/radio/", { waitUntil: "networkidle" });
  await p.waitForSelector("[data-radio-pagina] [data-rr='volumen-aviso']", { state: "attached", timeout: 10000 });
  const pag = p.locator("[data-radio-pagina]");
  ok(await pag.locator("[data-rr='volumen-caja']").isHidden(), "iPhone: /radio/ sin deslizador de volumen");
  ok(await pag.locator("[data-rr='volumen-aviso']").isVisible() && /botones del teléfono/.test(await pag.locator("[data-rr='volumen-aviso']").innerText()), "iPhone: aviso discreto de usar los botones de volumen");
  const desborde = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(desborde <= 0, "iPhone: sin desborde horizontal con el aviso", desborde + "px");
  await pag.screenshot({ path: path.join(CAPTURAS, `${MOTOR}-iphone-aviso-volumen.png`) });
  ok(errores.length === 0, "iPhone: sin errores de JavaScript", errores.slice(0, 3).join(" | "));
  await cerrar();
}

for (const movil of [false, true]) {
  try { await caso(movil); } catch (e) { fallas++; console.log(`FALLA [${MOTOR}] ${movil ? "celular" : "computadora"}: ${e.message.split("\n")[0]}`); }
}
try { await casoIPhone(); } catch (e) { fallas++; console.log(`FALLA [${MOTOR}] iPhone: ${e.message.split("\n")[0]}`); }
console.log(fallas ? `${fallas} fallas` : "todo bien");
process.exitCode = fallas ? 1 : 0;
