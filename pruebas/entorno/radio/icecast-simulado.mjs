// Servidor de radio SIMULADO para desarrollo (imita lo que usa la web de un Icecast 2.4 real).
// No hace falta vMix, FFmpeg ni Icecast. Solo escucha en 127.0.0.1. NO es para producción.
//
//   node radio/icecast-simulado.mjs [--puerto 8150] [--montaje /vivo] [--generador] [--clave fuente-local]
//
// Dos maneras de recibir audio:
//   1) --generador: genera aquí mismo un audio de prueba (WAV PCM en tiempo real: ruido de
//      tribuna + tonos que imitan un relato). Es un sustituto SIMULADO del audio de vMix.
//   2) Fuente real: acepta una conexión de fuente como Icecast (PUT o SOURCE con usuario
//      «source» y contraseña --clave). Sirve para probar FFmpeg o BUTT en la PC sin Internet:
//        ffmpeg -re -i prueba.mp3 -c:a libmp3lame -b:a 96k -content_type audio/mpeg -f mp3 icecast://source:fuente-local@127.0.0.1:8150/vivo
//
// Lo que ve la web (igual que Icecast):
//   GET /vivo               → el audio en directo (un oyente por conexión)
//   GET /status-json.xsl    → {"icestats":{"source":{...,"listeners":N}}}; sin fuente no hay "source"
// Controles SOLO para las pruebas automáticas (en Icecast real no existen):
//   POST /_control/iniciar | /_control/detener | /_control/cortar-oyentes | /_control/estado
import http from "node:http";

const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const PUERTO = Number(arg("puerto", 8150));
const MONTAJE = arg("montaje", "/vivo");
const CLAVE = arg("clave", "fuente-local");
const GENERADOR = process.argv.includes("--generador");

/* ---------------- estado ---------------- */
const oyentes = new Set();          // respuestas HTTP abiertas
let fuente = null;                  // { tipo: "generador"|"externa", inicio: Date, contenido, cabecera?: Buffer, detener() }
let pico = 0;

/* ---------------- generador de audio de prueba (WAV PCM 16 bits, mono) ---------------- */
const TASA = 22050;
function cabeceraWav() {
  const b = Buffer.alloc(44);
  b.write("RIFF", 0); b.writeUInt32LE(0xffffffff, 4); b.write("WAVE", 8);
  b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(TASA, 24); b.writeUInt32LE(TASA * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(0xffffffff, 40);
  return b;
}
function iniciarGenerador() {
  let t = 0, rosa = 0;
  const MS = 100, MUESTRAS = TASA * MS / 1000;
  const intervalo = setInterval(() => {
    const b = Buffer.alloc(MUESTRAS * 2);
    for (let i = 0; i < MUESTRAS; i++, t++) {
      const s = t / TASA;
      rosa = rosa * 0.97 + (Math.random() * 2 - 1) * 0.03;                 // «tribuna»: ruido suave
      const silaba = Math.max(0, Math.sin(2 * Math.PI * 3.1 * s));          // «relato»: ráfagas de voz
      const frase = Math.sin(2 * Math.PI * 0.18 * s) > -0.3 ? 1 : 0;
      const voz = frase * silaba * Math.sin(2 * Math.PI * (190 + 40 * Math.sin(2 * Math.PI * 0.7 * s)) * s);
      const v = Math.max(-1, Math.min(1, rosa * 2.2 + voz * 0.35));
      b.writeInt16LE(Math.round(v * 32767 * 0.8), i * 2);
    }
    difundir(b);
  }, MS);
  fuente = { tipo: "generador", inicio: new Date(), contenido: "audio/wav", cabecera: cabeceraWav(), detener: () => clearInterval(intervalo) };
  console.log("Fuente SIMULADA iniciada (generador WAV).");
}

function difundir(buf) {
  for (const r of oyentes) {
    // Oyente lento: si el búfer de salida pasa de ~2 MB se lo corta (como hace Icecast con queue-size)
    if (r.writableLength > 2 * 1024 * 1024) { r.destroy(); oyentes.delete(r); continue; }
    r.write(buf);
  }
}

function terminarFuente(motivo) {
  if (!fuente) return;
  fuente.detener();
  fuente = null;
  for (const r of oyentes) r.end();   // Icecast cierra a los oyentes cuando la fuente se va (sin fallback)
  oyentes.clear();
  console.log("Fuente terminada:", motivo);
}

/* ---------------- servidor ---------------- */
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Origin, Accept, X-Requested-With, Content-Type, Icy-MetaData, Range" };

function estadoJson() {
  const ice = { admin: "simulado@localhost", host: "127.0.0.1", location: "Simulado", server_id: "Icecast 2.4.4 (SIMULADO)", server_start_iso8601: arranque.toISOString() };
  if (fuente) ice.source = {
    audio_info: fuente.tipo === "generador" ? "channels=1;samplerate=22050" : "bitrate=96", bitrate: fuente.tipo === "generador" ? 352 : 96,
    genre: "Deportes", listener_peak: pico, listeners: oyentes.size, listenurl: `http://127.0.0.1:${PUERTO}${MONTAJE}`,
    server_description: "RedDeportiva Radio (simulado)", server_name: "RedDeportiva Radio", server_type: fuente.contenido,
    stream_start_iso8601: fuente.inicio.toISOString(), title: "Prueba simulada"
  };
  return { icestats: ice };
}
const arranque = new Date();

http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }

  /* --- fuente externa (FFmpeg/BUTT): PUT o SOURCE al montaje --- */
  if ((req.method === "PUT" || req.method === "SOURCE") && url.pathname === MONTAJE) {
    const [, b64] = String(req.headers.authorization || "").split(" ");
    const [usuario, clave] = Buffer.from(b64 || "", "base64").toString().split(":");
    if (usuario !== "source" || clave !== CLAVE) { res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Icecast2 Server"' }); return res.end(); }
    if (fuente) { res.writeHead(403); return res.end("Mountpoint in use"); }
    res.writeHead(200);
    fuente = { tipo: "externa", inicio: new Date(), contenido: req.headers["content-type"] || "audio/mpeg", detener: () => req.destroy() };
    console.log("Fuente EXTERNA conectada:", fuente.contenido);
    req.on("data", difundir);
    req.on("close", () => terminarFuente("la fuente externa se desconectó"));
    return;
  }

  /* --- oyentes --- */
  if (req.method === "GET" && url.pathname === MONTAJE) {
    if (!fuente) { res.writeHead(404, cors); return res.end("The file you requested could not be found"); }
    res.writeHead(200, { ...cors, "Content-Type": fuente.contenido, "Cache-Control": "no-cache, no-store", "icy-name": "RedDeportiva Radio", "icy-br": "96", Connection: "close" });
    if (fuente.cabecera) res.write(fuente.cabecera);
    oyentes.add(res); pico = Math.max(pico, oyentes.size);
    const fuera = () => oyentes.delete(res);
    req.on("close", fuera); res.on("close", fuera);
    return;
  }

  if (req.method === "GET" && url.pathname === "/status-json.xsl") {
    res.writeHead(200, { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" });
    return res.end(JSON.stringify(estadoJson()));
  }

  /* --- controles de prueba --- */
  if (req.method === "POST" && url.pathname.startsWith("/_control/")) {
    const accion = url.pathname.slice(10);
    if (accion === "iniciar" && !fuente) iniciarGenerador();
    else if (accion === "detener") terminarFuente("detenida desde el control de pruebas");
    else if (accion === "cortar-oyentes") { for (const r of oyentes) r.destroy(); oyentes.clear(); }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ fuente: fuente ? fuente.tipo : null, oyentes: oyentes.size, pico }));
  }

  res.writeHead(404, cors); res.end("No encontrado");
}).listen(PUERTO, "127.0.0.1", () => {
  console.log(`Radio SIMULADA en http://127.0.0.1:${PUERTO}${MONTAJE}  (estado: /status-json.xsl)`);
  if (GENERADOR) iniciarGenerador();
});
