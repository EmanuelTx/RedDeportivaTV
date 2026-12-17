// SOLO PRUEBAS · Demostración NAVEGABLE de RedDeportiva Radio en la web (rama radio-en-vivo, sin publicar).
//   node radio/demo-navegable.mjs            → http://127.0.0.1:8146/demo/  (panel de control de la demostración)
//   node radio/tunel-pruebas.mjs             → (opcional, en otra ventana) enlace HTTPS temporal para el celular
//
// · Es la web local de PRUEBAS (servidor-local.mjs, puerto 8140; se inicia sola si no está) detrás de la misma puerta
//   limitada que radio/servidor-publico-pruebas.mjs: solo páginas, archivos y /api/en-vivo; nunca el panel (/admin),
//   la API de control ni métodos de escritura. No toca la base de datos ni producción.
// · El estado de la radio (/api/en-vivo) lo decide el panel /demo/: sin emisión, al aire con NUESTRO reproductor
//   (audio de prueba generado en esta PC), al aire con el reproductor OFICIAL de Caster.fm (token público leído con
//   su API oficial; suena solo si el servidor gratuito de Caster está encendido y recibiendo), gol, corte y vuelta.
// · Sin YouTube. No reemplaza ni modifica el reproductor oficial de Caster. Nunca imprime tokens ni contraseñas.
import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PUERTO = 8146;
const WEB = { host: "127.0.0.1", port: 8140 };
const AUDIO = { host: "127.0.0.1", port: 8152 };
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ENTORNO = path.resolve(AQUI, "..");
const PROHIBIDO = /^\/(admin|api(?!\/en-vivo(\/|$))|functions|pruebas|datos-prueba|_pruebas|supabase|\.)/i;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const hijos = [];

async function responde(url) { try { const r = await fetch(url, { signal: AbortSignal.timeout(2000) }); return r.status < 500; } catch { return false; } }
async function asegurar(nombre, url, args) {
  if (await responde(url)) return console.log(`${nombre}: ya estaba en marcha`);
  const h = spawn(process.execPath, args, { cwd: ENTORNO, stdio: "ignore", windowsHide: true });
  hijos.push(h);
  for (let i = 0; i < 60 && !(await responde(url)); i++) await esperar(500);
  console.log(`${nombre}: ${await responde(url) ? "iniciado" : "NO responde"}`);
}

// ---------- Token público de Caster (opcional) ----------
let tokenCaster = null;
try {
  process.env.RDTV_CREDENCIAL_PREFIJO = "RDTV-CasterPrueba";
  const { leerCredencial } = await import("file:///C:/Users/toggl/Documents/RedDeportivaTV-BroadcastStudio/servidor/proteccion-windows.mjs");
  const t = await leerCredencial("radio-caster-pruebas");
  if (t) {
    const r = await fetch("https://hub.cloud.caster.fm/private/checkToken", { headers: { Authorization: `Bearer ${t}`, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    tokenCaster = (await r.json().catch(() => null))?.public_token || null;
  }
} catch { tokenCaster = null; }
console.log(`Reproductor oficial de Caster: ${tokenCaster ? "disponible" : "no disponible (sin token de la cuenta de prueba)"}`);

// ---------- Estado simulado ----------
const PARTIDO = { titulo: null, campeonato: "Torneo Integración de la Plaza", categoria: "Primera", jornada: "Fecha 7", local: "Libre Sport Caaguazú", visitante: "San Luis", escudo_local: null, escudo_visitante: null };
const d = { escena: "fuera", reproductor: "propio", marcador: [0, 0], cambio: null, periodo: "1T", relojDesde: Date.now(), inicio: null, retraso: 8, oyentes: 9 };
const audioUrl = () => (d.reproductor === "caster" && tokenCaster ? `https://www.caster.fm/reproductor/${tokenCaster}` : "/demo-audio/vivo");
function radio() {
  const ahora = new Date().toISOString();
  if (d.escena === "fuera") return { habilitada: false, al_aire: false, motivo: "desactivada", actualizado_en: ahora };
  if (d.escena === "corte") return { habilitada: true, al_aire: false, servidor: "ok", audio_url: audioUrl(), motivo: "sin_fuente", actualizado_en: ahora };
  return {
    habilitada: true, al_aire: true, servidor: "ok", audio_url: audioUrl(), calidad_kbps: 96, inicio: d.inicio, oyentes: d.oyentes, ...PARTIDO,
    marcador: d.marcador, cambio: d.cambio, retraso: d.retraso, periodo: d.periodo,
    reloj: { segundos: d.periodo === "2T" ? 1200 : 0, desde: new Date(d.relojDesde).toISOString() },
    video_url: null, patrocinadores: [], actualizado_en: ahora
  };
}
const ESCENAS = {
  fuera: () => { d.escena = "fuera"; },
  "aire-propio": () => { d.reproductor = "propio"; if (d.escena !== "aire") { d.inicio = new Date().toISOString(); d.relojDesde = Date.now(); } d.escena = "aire"; },
  "aire-caster": () => { if (!tokenCaster) return "sin-token"; d.reproductor = "caster"; if (d.escena !== "aire") { d.inicio = new Date().toISOString(); d.relojDesde = Date.now(); } d.escena = "aire"; },
  "gol-local": () => { d.cambio = { en: new Date().toISOString(), previo: [...d.marcador] }; d.marcador = [d.marcador[0] + 1, d.marcador[1]]; },
  "gol-visitante": () => { d.cambio = { en: new Date().toISOString(), previo: [...d.marcador] }; d.marcador = [d.marcador[0], d.marcador[1] + 1]; },
  "segundo-tiempo": () => { d.periodo = "2T"; d.relojDesde = Date.now(); },
  reiniciar: () => { Object.assign(d, { marcador: [0, 0], cambio: null, periodo: "1T", relojDesde: Date.now() }); },
  corte: () => { if (d.escena === "aire") { d.escena = "corte"; cortarAudio(); } },
  vuelve: () => { if (d.escena === "corte") { d.escena = "aire"; d.inicio = new Date().toISOString(); emitirAudio(); } }
};

const PANEL = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Demostración · RedDeportiva Radio</title>
<style>
  body { margin: 0; font: 16px/1.45 "Segoe UI", system-ui, sans-serif; color: #15171b; background: #f3f4f6; }
  main { max-width: 760px; margin: 0 auto; padding: 22px 16px 48px; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 16px; margin: 22px 0 8px; }
  p { margin: 0 0 8px; color: #4b5059; }
  .estado { background: #fff; border: 1px solid #dfe2e6; border-left: 5px solid #d80f16; border-radius: 8px; padding: 12px 14px; margin: 14px 0; }
  .estado b { color: #15171b; }
  .fila { display: flex; flex-wrap: wrap; gap: 8px; }
  button, a.ir { font: inherit; font-size: 15px; padding: 10px 14px; border-radius: 8px; border: 1px solid #c9cdd3; background: #fff; color: #15171b; cursor: pointer; text-decoration: none; }
  button.prin { background: #d80f16; border-color: #d80f16; color: #fff; font-weight: 600; }
  button:disabled { opacity: .45; cursor: not-allowed; }
  a.ir { background: #15171b; color: #fff; border-color: #15171b; }
  ol { padding-left: 20px; color: #4b5059; } li { margin-bottom: 6px; }
  small { color: #6b7079; }
</style></head><body><main>
<h1>RedDeportiva Radio · demostración</h1>
<p>Web de <b>pruebas</b> con la radio integrada. Nada de esto está publicado: la web de producción no cambió.</p>
<div class="estado" id="estado">Cargando…</div>
<h2>1. La emisión</h2>
<div class="fila">
  <button class="prin" data-e="aire-propio">Al aire con nuestro reproductor</button>
  <button class="prin" data-e="aire-caster" id="b-caster">Al aire con el reproductor oficial de Caster</button>
  <button data-e="fuera">Sin emisión</button>
</div>
<h2>2. Durante el partido</h2>
<div class="fila">
  <button data-e="gol-local">Gol local</button><button data-e="gol-visitante">Gol visitante</button>
  <button data-e="segundo-tiempo">Empieza el 2.º tiempo</button><button data-e="reiniciar">Marcador 0-0</button>
</div>
<p><small>El marcador nuevo aparece 8 s después del gol, para no adelantarse al audio (como en la web real).</small></p>
<h2>3. Corte y vuelta</h2>
<div class="fila"><button data-e="corte">Se corta la emisión</button><button data-e="vuelve">Vuelve la emisión</button></div>
<p><small>Con el reproductor de Caster, a quien se quedó sin audio le aparece «La transmisión se restableció…» (la página lo nota en unos 15 s). Con nuestro reproductor la reconexión es sola.</small></p>
<h2>4. Recorrer la web</h2>
<div class="fila"><a class="ir" href="/" target="_blank">Portada</a><a class="ir" href="/radio/" target="_blank">Página de la radio</a><a class="ir" href="/noticias" target="_blank">Noticias</a><a class="ir" href="/agenda/" target="_blank">Agenda</a></div>
<h2>Qué mirar</h2>
<ol>
  <li>Portada sin emisión («No estamos al aire») y con la radio al aire («Escuchar»). Con la página abierta, cambiá la emisión desde acá: la portada y la página de la radio cambian solas en unos 30 s (o enseguida al volver a la pestaña).</li>
  <li>Página de la radio: marcador, reloj y período; el texto de arriba cambia solo.</li>
  <li>Tocá «Escuchar», minimizá el reproductor (barra inferior) y recorré Noticias o Agenda: la radio sigue.</li>
  <li>Corte y vuelta con el reproductor de Caster: aviso de reconexión en el panel y en la barra.</li>
  <li>Probalo en la computadora y en el celular.</li>
</ol>
<p><small>El reproductor de Caster es el oficial, sin cambios. Suena solo si el servidor gratuito de Caster está encendido y recibiendo una emisión de prueba; si no, muestra su propio aviso. Nuestro reproductor reproduce un audio de prueba generado en esta computadora.</small></p>
</main>
<script>
  const pintar = (e) => {
    const r = e.radio;
    document.getElementById("estado").innerHTML = r.al_aire
      ? "<b>Al aire</b> · " + (e.reproductor === "caster" ? "reproductor oficial de Caster" : "nuestro reproductor") + " · " + r.local + " " + r.marcador[0] + "-" + r.marcador[1] + " " + r.visitante + " · " + r.periodo
      : "<b>" + (e.escena === "corte" ? "Emisión cortada" : "Sin emisión") + "</b>";
    document.getElementById("b-caster").disabled = !e.caster;
  };
  const pedir = async (n) => pintar(await (await fetch("/demo/escena" + (n ? "?n=" + n : ""), { cache: "no-store" })).json());
  document.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => pedir(b.dataset.e)));
  pedir("");
</script></body></html>`;

function aWeb(req, res, url) {
  const cab = { ...req.headers, host: "localhost:8140" };
  delete cab.cookie; delete cab.authorization;
  const p = http.request({ ...WEB, method: req.method, path: url.pathname + url.search, headers: cab }, (r) => {
    const h = { ...r.headers, "x-robots-tag": "noindex, nofollow" };
    delete h["set-cookie"];
    res.writeHead(r.statusCode, h);
    r.pipe(res);
  });
  p.on("error", () => { res.writeHead(502); res.end("La web local de pruebas no responde"); });
  req.pipe(p);
}
const json = (res, o) => { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };

await asegurar("Web local de PRUEBAS (8140)", "http://127.0.0.1:8140/", ["servidor-local.mjs"]);
await asegurar("Servidor de audio de prueba (8152)", `http://127.0.0.1:${AUDIO.port}/status-json.xsl`, [path.join("radio", "icecast-simulado.mjs"), "--puerto", String(AUDIO.port), "--clave", "fuente-local"]);
// Audio de prueba en MP3 (como la emisión real, así suena también en iPhone): pitidos suaves + ruido de tribuna.
let ff = null;
function emitirAudio() {
  if (ff && ff.exitCode === null) return;
  ff = spawn(process.env.RDTV_FFMPEG || "ffmpeg", ["-hide_banner", "-loglevel", "error", "-re",
    "-f", "lavfi", "-i", "sine=frequency=330:beep_factor=2:sample_rate=44100", "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.05:sample_rate=44100",
    "-filter_complex", "[0:a]volume=0.25[a];[a][1:a]amix=inputs=2:normalize=0", "-c:a", "libmp3lame", "-b:a", "96k", "-ac", "1",
    "-content_type", "audio/mpeg", "-f", "mp3", `icecast://source:fuente-local@127.0.0.1:${AUDIO.port}/vivo`], { stdio: "ignore", windowsHide: true });
  hijos.push(ff);
}
function cortarAudio() { if (ff && ff.exitCode === null) ff.kill(); ff = null; }

emitirAudio();
const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405); return res.end(); }
  if (url.pathname === "/demo" || url.pathname === "/demo/") { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" }); return res.end(PANEL); }
  if (url.pathname === "/demo/escena") {
    const n = url.searchParams.get("n");
    if (n && ESCENAS[n]) ESCENAS[n]();
    if (d.escena === "aire") emitirAudio();
    return json(res, { escena: d.escena, reproductor: d.reproductor, caster: Boolean(tokenCaster), radio: (() => { const r = radio(); return { al_aire: r.al_aire, local: PARTIDO.local, visitante: PARTIDO.visitante, marcador: d.marcador, periodo: d.periodo }; })() });
  }
  if (url.pathname === "/api/en-vivo") return json(res, { en_vivo: [], radio: radio(), ahora: new Date().toISOString() });
  if (url.pathname === "/demo-audio/vivo") {
    const p = http.request({ ...AUDIO, method: "GET", path: "/vivo", headers: { "icy-metadata": "0" } }, (r) => { res.writeHead(r.statusCode, { ...r.headers, "cache-control": "no-store" }); r.pipe(res); });
    p.on("error", () => { res.writeHead(502); res.end(); });
    req.on("close", () => p.destroy());
    return p.end();
  }
  if (PROHIBIDO.test(url.pathname)) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); return res.end("No disponible en la demostración"); }
  aWeb(req, res, url);
});
servidor.listen(PUERTO, "127.0.0.1", () => console.log(`\nDemostración: http://127.0.0.1:${PUERTO}/demo/   (web: http://127.0.0.1:${PUERTO}/)`));
const salir = () => { for (const h of hijos) try { h.kill(); } catch { /* sigue */ } process.exit(0); };
process.on("SIGINT", salir); process.on("SIGTERM", salir);
