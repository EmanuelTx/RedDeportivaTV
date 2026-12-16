// SOLO PRUEBAS · Puerta pública y limitada de la web local de PRUEBAS (localhost:8140), para probar la radio desde
// teléfonos reales por un túnel HTTPS temporal (p. ej. «cloudflared tunnel --url http://127.0.0.1:8146»).
//   node radio/servidor-publico-pruebas.mjs        → http://127.0.0.1:8146/  (solo esta computadora)
// Deja pasar ÚNICAMENTE pedidos GET/HEAD de páginas públicas, archivos estáticos y /api/en-vivo.
// Bloquea el panel (/admin), cualquier otra API (incluida /api/radio/control), métodos de escritura y datos de prueba.
// Además registra cuánto tráfico pide cada teléfono a la web (para estimar el consumo de datos del sitio).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PUERTO = 8146;
const DESTINO = { host: "127.0.0.1", port: 8140 };
const PROHIBIDO = /^\/(admin|api(?!\/en-vivo(\/|$))|functions|pruebas|datos-prueba|_pruebas|supabase|\.)/i;
const REGISTRO = path.join(process.env.LOCALAPPDATA || ".", "RedDeportivaTV-dev", "radio-pruebas", "trafico-publico.jsonl");
fs.mkdirSync(path.dirname(REGISTRO), { recursive: true });

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (!["GET", "HEAD"].includes(req.method) || PROHIBIDO.test(url.pathname)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" });
    return res.end("No disponible en la versión de prueba");
  }
  const cab = { ...req.headers, host: "localhost:8140" };
  delete cab.cookie; delete cab.authorization;
  const p = http.request({ ...DESTINO, method: req.method, path: url.pathname + url.search, headers: cab }, (r) => {
    const h = { ...r.headers, "x-robots-tag": "noindex, nofollow" };
    delete h["set-cookie"];
    res.writeHead(r.statusCode, h);
    let bytes = 0;
    r.on("data", (d) => { bytes += d.length; });
    r.on("end", () => fs.appendFile(REGISTRO, JSON.stringify({ t: new Date().toISOString(), ruta: url.pathname, bytes, ua: String(req.headers["user-agent"] || "").slice(0, 60) }) + "\n", () => {}));
    r.pipe(res);
  });
  p.on("error", () => { res.writeHead(502); res.end("La web local de pruebas no responde"); });
  req.pipe(p);
}).listen(PUERTO, "127.0.0.1", () => console.log(`Puerta pública de prueba en http://127.0.0.1:${PUERTO}/ (solo páginas, archivos y /api/en-vivo)`));
