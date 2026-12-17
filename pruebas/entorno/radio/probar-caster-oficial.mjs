// SOLO PRUEBAS · Aviso «La transmisión se restableció» con el reproductor OFICIAL de Caster.fm (no la imitación).
// Requiere: node servidor-local.mjs (puerto 8140) y la cuenta gratuita de Caster ya configurada para pruebas
// (token privado y contraseña de emisión en el Administrador de credenciales, prefijo RDTV-CasterPrueba).
//   node radio/probar-caster-oficial.mjs
// Qué hace:
//   1. Enciende el servidor gratuito de Caster con su API oficial (si estaba apagado) y emite una señal de prueba con
//      FFmpeg (tono, 96 kbps) — la emisión de prueba autorizada.
//   2. Abre la web local con el reproductor oficial (embed.js de Caster, sin modificar) en computadora y celular.
//      El estado /api/en-vivo se simula en el navegador a partir del estado REAL del servidor de Caster
//      (al aire = el servidor tiene la fuente), como haría la web. No se toca la base de datos ni producción.
//   3. Corta la emisión, espera que el servidor la pierda, la restablece y comprueba el aviso y que el reproductor
//      oficial NO se recarga.
//   4. Deja todo como estaba: detiene FFmpeg y, si el servidor de Caster estaba apagado, lo apaga.
// Nunca imprime ni guarda el token público, el token privado, la contraseña de emisión ni la dirección del oyente.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir, BASE } from "../navegador.mjs";

process.env.RDTV_CREDENCIAL_PREFIJO = "RDTV-CasterPrueba";
const BS = "C:/Users/toggl/Documents/RedDeportivaTV-BroadcastStudio";
const { leerCredencial } = await import("file:///" + BS + "/servidor/proteccion-windows.mjs");
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const SALIDA = path.join(RAIZ, "docs", "demo-radio-web");
fs.mkdirSync(SALIDA, { recursive: true });
const CFG = JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA, "RedDeportivaTV-dev", "bs-caster", "config.json"), "utf8")).radio.pruebas.icecast;
const ESTADO = `https://${CFG.host}:${CFG.puerto}/status-json.xsl`;
const HUB = "https://hub.cloud.caster.fm";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toLocaleTimeString("es-PY"), ...a);
let bien = 0, mal = 0;
const fallas = [];
const ok = (c, t, d = "") => { if (c) bien++; else { mal++; fallas.push(t); } console.log(`  ${c ? "✔" : "✘"} ${t}${d ? " · " + d : ""}`); };
const hasta = async (fn, ms, cada = 1000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return { ms: Date.now() - t0, v }; await esperar(cada); } return null; };

async function hub(metodo, ruta) {
  const t = await leerCredencial("radio-caster-pruebas");
  const r = await fetch(HUB + ruta, { method: metodo, headers: { Authorization: `Bearer ${t}`, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  return { codigo: r.status, json: await r.json().catch(() => null) };
}
async function servidor() {
  try {
    const j = await (await fetch(ESTADO, { signal: AbortSignal.timeout(6000), cache: "no-store" })).json();
    const f = [].concat(j?.icestats?.source || []).find((x) => String(x.listenurl || "").endsWith(CFG.montaje));
    return { encendido: true, fuente: Boolean(f), oyentes: f?.listeners ?? null };
  } catch { return { encendido: false, fuente: false }; }
}

// ---------- FFmpeg (señal de prueba) ----------
const FFMPEG = process.env.RDTV_FFMPEG || "ffmpeg";
let ff = null;
async function emitir() {
  const clave = await leerCredencial("radio-icecast-pruebas");
  if (!clave) throw new Error("Falta la contraseña de emisión de prueba");
  const destino = `icecast://source:${encodeURIComponent(clave)}@${CFG.host}:${CFG.puerto}${CFG.montaje}`;
  ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-re", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
    "-c:a", "libmp3lame", "-b:a", "96k", "-ac", "1", "-content_type", "audio/mpeg", "-ice_name", "RedDeportiva Radio (prueba)", "-f", "mp3", destino],
    { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  ff.stderr.on("data", () => { /* puede traer la dirección con la contraseña: nunca se muestra */ });
}
function cortar() { if (ff && ff.exitCode === null) ff.kill(); ff = null; }

let estabaEncendido = null;
const res = { fecha: new Date().toISOString(), tipo: "REAL (reproductor oficial de Caster.fm, plan gratuito)", medidas: {} };
try {
  const tok = await hub("GET", "/private/checkToken");
  const publico = tok.json?.public_token;
  ok(tok.codigo === 200 && typeof publico === "string" && publico.length > 10, "Token público leído con la API oficial (no se muestra)");
  const AUDIO_URL = `https://www.caster.fm/reproductor/${publico}`;

  const s0 = await servidor();
  estabaEncendido = s0.encendido;
  log(`Servidor de Caster: ${s0.encendido ? "encendido" : "apagado"}${s0.fuente ? " (con fuente: otra emisión en curso)" : ""}`);
  if (s0.fuente) throw new Error("El servidor de Caster ya recibe audio: no se interrumpe una emisión ajena");
  if (!s0.encendido) {
    const r = await hub("POST", "/private/server/start");
    ok(r.codigo >= 200 && r.codigo < 300, "Servidor de Caster encendido con la API oficial", `HTTP ${r.codigo}`);
    ok((await hasta(async () => (await servidor()).encendido, 120000, 3000)) !== null, "El servidor responde");
  }
  await emitir();
  const aire = await hasta(async () => (await servidor()).fuente, 60000, 2000);
  ok(aire !== null, "Emisión de prueba recibida por el servidor de Caster", aire ? `${(aire.ms / 1000).toFixed(0)} s` : "");

  for (const movil of [false, true]) {
    const et = movil ? "celular" : "computadora";
    console.log(`\n${et}`);
    // Celular con escala 1: con escala 2 o 3, el Chromium de pruebas le pasa al marco de otro dominio (el de Caster)
    // un ancho dividido por la escala (177 px en vez de 354) y la captura lo muestra chico y cortado. En un teléfono
    // real no pasa; se comprobó midiendo el ancho por dentro del marco con escala 1, 2 y 3 (354 / 177 / 118 px).
    const base = await abrir({ movil });
    let contexto = base.contexto;
    let cerrar = base.cerrar;
    if (movil) {
      contexto = await base.contexto.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
      cerrar = async () => { await contexto.close(); await base.cerrar(); };
      await contexto.route(/\/rest\/v1\/rpc\/en_vivo_publico/, (r) => r.abort()); // usa la simulación de /api/en-vivo
    }
    let consultas = 0;
    await contexto.route("**/api/en-vivo", async (r) => {
      consultas++;
      const s = await servidor();
      const radio = s.fuente
        ? { habilitada: true, al_aire: true, servidor: "ok", audio_url: AUDIO_URL, calidad_kbps: 96, inicio: new Date(Date.now() - 600000).toISOString(), oyentes: s.oyentes,
            titulo: null, campeonato: "Torneo Integración de la Plaza", categoria: "Primera", local: "Libre Sport Caaguazú", visitante: "San Luis",
            marcador: [2, 1], cambio: null, retraso: 8, periodo: "2T", reloj: { segundos: 1200, desde: new Date(Date.now() - 65000).toISOString() }, video_url: null, patrocinadores: [], actualizado_en: new Date().toISOString() }
        : { habilitada: true, al_aire: false, servidor: "ok", audio_url: AUDIO_URL, motivo: "sin_fuente", actualizado_en: new Date().toISOString() };
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ en_vivo: [], radio, ahora: new Date().toISOString() }) });
    });
    await contexto.route(/ytimg\.com|youtube\.com/, (r) => r.abort());
    const p = await contexto.newPage();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    await p.waitForSelector("#aire [data-radio-escuchar]", { timeout: 20000 });
    await p.locator("#aire [data-radio-escuchar]").first().click();
    const el = await p.waitForSelector('#rdtv-radio [data-rr="externo"] iframe', { timeout: 30000 }).catch(() => null);
    ok(el !== null, "El reproductor OFICIAL de Caster carga dentro de nuestro panel");
    if (!el) { await cerrar(); continue; }
    const src0 = await el.getAttribute("src");
    ok(/caster\.fm/.test(src0 || ""), "El marco es de Caster (widgets.cloud.caster.fm), sin modificar");
    await p.evaluate(() => { window.__marco = document.querySelector('#rdtv-radio [data-rr="externo"] iframe'); });
    await p.frameLocator('#rdtv-radio [data-rr="externo"] iframe').locator("text=PLAY").first().waitFor({ timeout: 30000 }).catch(() => {});
    await esperar(3000);
    await p.screenshot({ path: path.join(SALIDA, `${et}-caster-oficial.png`) });
    log(`captura ${et}-caster-oficial.png`);
    await p.frameLocator('#rdtv-radio [data-rr="externo"] iframe').locator("text=PLAY").first().click({ timeout: 10000 }).catch(() => {});
    await esperar(5000);

    // Corte real de la emisión
    const t0 = Date.now();
    cortar();
    const perdio = await hasta(async () => !(await servidor()).fuente, 90000, 2000);
    ok(perdio !== null, "Corte: el servidor de Caster pierde la fuente", perdio ? `${(perdio.ms / 1000).toFixed(0)} s` : "");
    const vioCorte = await hasta(async () => p.evaluate(() => window.RDTVRadio?.estado()?.datos?.al_aire === false), 40000, 1000);
    ok(vioCorte !== null, "La página nota el corte (consulta cada 15 s con el reproductor de Caster abierto)", vioCorte ? `${(vioCorte.ms / 1000).toFixed(0)} s` : "");
    ok(!(await p.locator(".rr-aviso-vuelta").isVisible().catch(() => false)), "Durante el corte no hay aviso de vuelta");
    await emitir();
    const volvio = await hasta(async () => (await servidor()).fuente, 90000, 2000);
    ok(volvio !== null, "Se restablece la emisión en Caster", volvio ? `${(volvio.ms / 1000).toFixed(0)} s` : "");
    const aviso = await hasta(async () => p.locator(".rr-aviso-vuelta").isVisible().catch(() => false), 40000, 1000);
    ok(aviso !== null, "Aparece «La transmisión se restableció…» con el reproductor OFICIAL", aviso ? `${((Date.now() - t0) / 1000).toFixed(0)} s desde el corte` : "");
    const mismo = await p.evaluate(() => window.__marco === document.querySelector('#rdtv-radio [data-rr="externo"] iframe') && window.__marco.isConnected);
    const src1 = await p.locator('#rdtv-radio [data-rr="externo"] iframe').getAttribute("src").catch(() => null);
    ok(mismo && src1 === src0, "El reproductor oficial NO se recargó ni se reemplazó (mismo marco, misma dirección)");
    await p.screenshot({ path: path.join(SALIDA, `${et}-caster-oficial-aviso.png`) });
    log(`captura ${et}-caster-oficial-aviso.png`);
    await p.locator("#rr-hoja [data-rr-accion='contraer']").click().catch(() => {});
    await esperar(800);
    const textoBarra = await p.locator(".rr-mini").innerText().catch(() => "");
    ok(/Volvió · tocá PLAY/.test(textoBarra), "Con el panel minimizado, la barra también lo indica");
    await p.screenshot({ path: path.join(SALIDA, `${et}-caster-oficial-aviso-barra.png`) });
    res.medidas[et] = { corteDetectadoS: vioCorte ? Math.round(vioCorte.ms / 1000) : null, avisoDesdeCorteS: aviso ? Math.round((Date.now() - t0) / 1000) : null, consultas };
    await cerrar();
  }
} catch (e) { mal++; fallas.push("Excepción: " + e.message.replace(/icecast:\/\/[^\s]+/g, "icecast://…")); console.error("Error:", e.message.replace(/icecast:\/\/[^\s]+/g, "icecast://…")); }
finally {
  cortar();
  if (estabaEncendido === false) {
    await esperar(3000);
    const r = await hub("POST", "/private/server/stop").catch(() => ({ codigo: 0 }));
    log(`Servidor de Caster apagado otra vez (estaba apagado al empezar) · HTTP ${r.codigo}`);
  }
}
res.bien = bien; res.mal = mal; res.fallas = fallas;
fs.mkdirSync(path.join(RAIZ, "pruebas", "resultados"), { recursive: true });
fs.writeFileSync(path.join(RAIZ, "pruebas", "resultados", "caster-oficial-aviso.json"), JSON.stringify(res, null, 2));
console.log(`\n${bien}/${bien + mal} correctas${mal ? " · FALLAS: " + fallas.join(" | ") : ""}`);
process.exit(mal ? 1 : 0);
