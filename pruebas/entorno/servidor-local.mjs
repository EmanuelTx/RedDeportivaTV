// Servidor LOCAL que imita Cloudflare Pages: sirve los archivos del repositorio y ejecuta
// las Functions reales (functions/**) contra el proyecto de PRUEBAS. Solo escucha en localhost
// (con RDTV_RED=1, también en la red de la casa, para probar en un celular real).
//   node servidor-local.mjs [puerto]
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import crypto from "node:crypto";
import { AQUI, URL_PRUEBAS, CLAVE_PUBLICA_PRUEBAS, PUERTO_LOCAL, sinProduccion } from "./proyecto.mjs";

// RDTV_RAIZ permite servir OTRA copia del sitio (p. ej. la versión publicada, para pruebas de compatibilidad).
const RAIZ = process.env.RDTV_RAIZ ? path.resolve(process.env.RDTV_RAIZ) : path.resolve(AQUI, "..", "..");
const FUNC = path.join(RAIZ, "functions");
const puerto = Number(process.argv[2]) || PUERTO_LOCAL;
// Modo de comparación: RDTV_MODO=produccion-lectura usa la base de PRODUCCIÓN solo para LEER (las Functions
// solo hacen GET con la clave pública, como cualquier visitante). Nunca para pruebas con escritura.
const LECTURA_PRODUCCION = process.env.RDTV_MODO === "produccion-lectura";
// RDTV_RED=1: también escucha en la red de la casa (para probar en un celular real). Solo con PRUEBAS.
const EN_RED = process.env.RDTV_RED === "1";
if (EN_RED && LECTURA_PRODUCCION) throw new Error("RDTV_RED no se permite junto con produccion-lectura");
let env;
if (LECTURA_PRODUCCION) {
  const c = await (await fetch("https://reddeportivatv.pages.dev/api/config")).json();
  env = { SUPABASE_URL: c.supabaseUrl, SUPABASE_PUBLISHABLE_KEY: c.supabaseKey };
  console.log("MODO: PRODUCCIÓN SOLO LECTURA (clave pública)");
} else {
  sinProduccion(URL_PRUEBAS, CLAVE_PUBLICA_PRUEBAS);
  env = { SUPABASE_URL: URL_PRUEBAS, SUPABASE_PUBLISHABLE_KEY: CLAVE_PUBLICA_PRUEBAS };
}
// Copia local de las FOTOS (/img/…), como hace Cloudflare en el sitio real. Sin esto cada prueba volvía a
// descargar todas las fotos desde Supabase (cuota «Cached Egress»: en noviembre las pruebas gastaron 5,6 GB).
// Solo guarda claves /img/; el resto de las Functions (en vivo, portada) siguen sin caché, igual que antes.
const CARPETA_FOTOS = path.join(process.env.LOCALAPPDATA || os.tmpdir(), "RedDeportivaTV-dev", "cache-img", LECTURA_PRODUCCION ? "produccion" : "pruebas");
fs.mkdirSync(CARPETA_FOTOS, { recursive: true });
const esFoto = (pedido) => { try { return new URL(typeof pedido === "string" ? pedido : pedido.url).pathname.startsWith("/img/"); } catch { return false; } };
const archivoFoto = (pedido) => path.join(CARPETA_FOTOS, crypto.createHash("sha1").update(typeof pedido === "string" ? pedido : pedido.url).digest("hex"));
globalThis.caches = { default: {
  async match(pedido) {
    if (!esFoto(pedido)) return undefined;
    const a = archivoFoto(pedido);
    if (!fs.existsSync(a + ".json")) return undefined;
    const meta = JSON.parse(fs.readFileSync(a + ".json", "utf8"));
    return new Response(fs.readFileSync(a), { status: meta.status, headers: meta.headers });
  },
  async put(pedido, resp) {
    if (!esFoto(pedido)) return;
    const a = archivoFoto(pedido);
    fs.writeFileSync(a, Buffer.from(await resp.arrayBuffer()));
    fs.writeFileSync(a + ".json", JSON.stringify({ status: resp.status, headers: Object.fromEntries(resp.headers.entries()) }));
  },
  async delete(pedido) {
    if (!esFoto(pedido)) return false;
    const a = archivoFoto(pedido);
    for (const x of [a, a + ".json"]) if (fs.existsSync(x)) fs.unlinkSync(x);
    return true;
  }
} };
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };

// ---- tabla de rutas a partir de functions/ ----
const rutas = [];
(function recorrer(dir, prefijo) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith("_")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { recorrer(p, prefijo + "/" + e.name); continue; }
    if (!e.name.endsWith(".js")) continue;
    const base = e.name.slice(0, -3);
    const partes = (base === "index" ? prefijo : prefijo + "/" + base).split("/").filter(Boolean);
    const nombres = []; let patron = "^";
    for (const s of partes) {
      let m;
      if ((m = s.match(/^\[\[(.+)\]\]$/))) { nombres.push(m[1]); patron += "(?:/(.*))?"; }
      else if ((m = s.match(/^\[(.+)\]$/))) { nombres.push(m[1]); patron += "/([^/]+)"; }
      else patron += "/" + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    rutas.push({ re: new RegExp(patron + "/?$"), nombres, archivo: p, peso: partes.filter((s) => !s.startsWith("[")).length * 10 - partes.filter((s) => s.startsWith("[[")).length * 100 });
  }
})(FUNC, "");
rutas.sort((a, b) => b.peso - a.peso);

const assets = { fetch: async (r) => { const u = new URL(r instanceof Request ? r.url : String(r)); const f = archivoEstatico(u.pathname); return f ? new Response(fs.readFileSync(f), { headers: { "content-type": TIPOS[path.extname(f)] || "application/octet-stream" } }) : new Response("no encontrado", { status: 404 }); } };

function archivoEstatico(ruta) {
  let p = decodeURIComponent(ruta); if (p.endsWith("/")) p += "index.html";
  const f = path.resolve(RAIZ, "." + p);
  if (!f.startsWith(RAIZ + path.sep) || /(^|[\\/])(\.git|node_modules|\.claude|respaldos)([\\/]|$)/.test(path.relative(RAIZ, f))) return null;
  return fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${puerto}`);
    // Página de diagnóstico SOLO de pruebas (no forma parte del sitio): qué permite el navegador del celular.
    if (url.pathname === "/_pruebas/diagnostico-radio") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(fs.readFileSync(path.join(AQUI, "radio", "diagnostico-iphone.html")));
    }
    // Prueba del reproductor oficial de Caster.fm (plan gratuito) dentro del diseño de la radio. SOLO PRUEBAS.
    if (url.pathname === "/_pruebas/caster") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(fs.readFileSync(path.join(AQUI, "radio", "caster-prueba.html")));
    }
    // Audio de prueba por la MISMA dirección del sitio (así la prueba también funciona si el sitio va por HTTPS).
    if (url.pathname === "/_pruebas/audio") {
      const origen = process.env.RDTV_AUDIO_PRUEBA || "http://127.0.0.1:8010/vivo";
      const q = http.get(origen, (r2) => { res.writeHead(r2.statusCode, { "content-type": r2.headers["content-type"] || "audio/mpeg", "cache-control": "no-store" }); r2.pipe(res); });
      q.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      req.on("close", () => q.destroy());
      return;
    }
    // Resultados de la página de diagnóstico del celular (se guardan fuera del repositorio).
    if (url.pathname === "/_pruebas/informe" && req.method === "POST") {
      let cuerpo = ""; for await (const t of req) { cuerpo += t; if (cuerpo.length > 50000) break; }
      try {
        const dir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), "RedDeportivaTV-dev", "radio-pruebas");
        fs.mkdirSync(dir, { recursive: true });
        fs.appendFileSync(path.join(dir, "informes-celular.jsonl"), JSON.stringify({ fecha: new Date().toISOString(), ...JSON.parse(cuerpo) }) + "\n");
      } catch (_) { /* informe inválido: se ignora */ }
      res.writeHead(204); return res.end();
    }
    for (const r of rutas) {
      const m = url.pathname.match(r.re); if (!m) continue;
      const mod = await import(pathToFileURL(r.archivo).href + "?t=" + fs.statSync(r.archivo).mtimeMs);
      const metodo = req.method === "HEAD" ? "GET" : req.method;
      const fn = mod["onRequest" + metodo[0] + metodo.slice(1).toLowerCase()] || mod.onRequest;
      if (!fn) break;
      const params = Object.fromEntries(r.nombres.map((n, i) => [n, decodeURIComponent(m[i + 1] ?? "")]));
      let cuerpo;
      if (req.method !== "GET" && req.method !== "HEAD") {
        const trozos = []; for await (const t of req) trozos.push(t);
        cuerpo = Buffer.concat(trozos);
      }
      const cuerpoReq = new Request(url.href, { method: req.method, headers: req.headers, body: cuerpo });
      const resp = await fn({ request: cuerpoReq, env, params, data: {}, waitUntil() {}, next: () => assets.fetch(cuerpoReq), env_: undefined });
      res.writeHead(resp.status, Object.fromEntries([...resp.headers.entries(), ["cache-control", "no-store"]]));
      return res.end(Buffer.from(await resp.arrayBuffer()));
    }
    const f = archivoEstatico(url.pathname) || (url.pathname === "/" ? archivoEstatico("/index.html") : null);
    if (!f) { res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); return res.end(fs.existsSync(path.join(RAIZ, "404.html")) ? fs.readFileSync(path.join(RAIZ, "404.html")) : "404"); }
    res.writeHead(200, { "content-type": TIPOS[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(fs.readFileSync(f));
  } catch (e) { console.error(e); res.writeHead(500); res.end("Error: " + e.message); }
}).listen(puerto, EN_RED ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Servidor de pruebas en http://localhost:${puerto}/ (proyecto de PRUEBAS)`);
  if (EN_RED) for (const l of Object.values(os.networkInterfaces()).flat()) if (l && l.family === "IPv4" && !l.internal) console.log(`  En la red de la casa: http://${l.address}:${puerto}/`);
});
