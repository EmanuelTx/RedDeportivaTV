// Servidor AISLADO para probar la pantalla de bloqueo del iPhone por HTTPS (con un túnel temporal).
//   node radio/servidor-diagnostico.mjs        → http://127.0.0.1:8145/  (solo esta computadora)
// Sirve ÚNICAMENTE: la página de diagnóstico, los 3 PNG del logo y el audio de prueba del Icecast local.
// No sirve el sitio, ni el panel, ni la API, ni toca ninguna base de datos. Todo lo demás: 404.
// Exponerlo por un túnel (p. ej. «cloudflared tunnel --url http://127.0.0.1:8145») requiere autorización
// del responsable y se cierra al terminar la prueba.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "..", "..", "..");
const PUERTO = 8145;
const AUDIO = process.env.RDTV_AUDIO_PRUEBA || "http://127.0.0.1:8010/vivo";
const ICONOS = { "/assets/img/iconos/apple-touch-icon.png": 1, "/assets/img/iconos/icono-192.png": 1, "/assets/img/iconos/icono-512.png": 1 };
const INFORMES = path.join(process.env.LOCALAPPDATA || os.tmpdir(), "RedDeportivaTV-dev", "radio-pruebas", "informes-celular.jsonl");
const SEGURIDAD = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/_pruebas/diagnostico-radio")) {
    res.writeHead(200, { ...SEGURIDAD, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(fs.readFileSync(path.join(AQUI, "diagnostico-iphone.html")));
  }
  if (req.method === "GET" && ICONOS[url.pathname]) {
    // Igual que el sitio real: PNG con caché normal.
    res.writeHead(200, { ...SEGURIDAD, "content-type": "image/png", "cache-control": "public, max-age=3600" });
    return res.end(fs.readFileSync(path.join(RAIZ, url.pathname)));
  }
  if (req.method === "GET" && url.pathname === "/_pruebas/audio") {
    const q = http.get(AUDIO, (r2) => { res.writeHead(r2.statusCode, { ...SEGURIDAD, "content-type": "audio/mpeg", "cache-control": "no-store" }); r2.pipe(res); });
    q.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.on("close", () => q.destroy());
    return;
  }
  if (req.method === "POST" && url.pathname === "/_pruebas/informe") {
    let cuerpo = ""; for await (const t of req) { cuerpo += t; if (cuerpo.length > 50000) break; }
    try {
      fs.mkdirSync(path.dirname(INFORMES), { recursive: true });
      fs.appendFileSync(INFORMES, JSON.stringify({ fecha: new Date().toISOString(), origen: "servidor-diagnostico", ...JSON.parse(cuerpo) }) + "\n");
    } catch (_) { /* informe inválido: se ignora */ }
    res.writeHead(204, SEGURIDAD); return res.end();
  }
  res.writeHead(404, { ...SEGURIDAD, "content-type": "text/plain; charset=utf-8" }); res.end("No encontrado");
}).listen(PUERTO, "127.0.0.1", () => console.log(`Diagnóstico aislado en http://127.0.0.1:${PUERTO}/ (audio: ${AUDIO})`));
