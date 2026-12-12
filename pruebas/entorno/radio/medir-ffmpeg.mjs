// Pruebas con FFmpeg REAL (el mismo codificador que usará Broadcast Studio) contra un servidor local.
//
//   node radio/medir-ffmpeg.mjs calidad            64/96/128 kbps: bitrate real, CPU/RAM, formato, muestras para escuchar
//   node radio/medir-ffmpeg.mjs latencia           pitidos cada 20 s → retraso real codificador → servidor → Edge
//   node radio/medir-ffmpeg.mjs fallas             cortes de FFmpeg, servidor caído, red congelada y recuperación del reproductor
//   node radio/medir-ffmpeg.mjs larga --minutos 60 estabilidad prolongada
//   node radio/medir-ffmpeg.mjs carga --oyentes 150  muchos oyentes a la vez (CPU/RAM del servidor)
//
// SERVIDOR=simulado (por defecto: levanta radio/icecast-simulado.mjs en 127.0.0.1:8151)
// SERVIDOR=icecast  arranca el Icecast REAL instalado (radio/icecast-local.mjs) en 127.0.0.1:8000
// Las muestras y los resultados quedan en %LOCALAPPDATA%\RedDeportivaTV-dev\radio-pruebas (fuera del repositorio).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { arrancarIcecast, clavesIcecast } from "./icecast-local.mjs";

const MODO = process.argv[2] || "calidad";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const REAL = (process.env.SERVIDOR || "simulado") === "icecast";
const PUERTO = REAL ? 8000 : 8151;
const CLAVE = REAL ? clavesIcecast().fuente : "fuente-local";
const BASE_AUDIO = `http://127.0.0.1:${PUERTO}`;
const DIR = path.join(process.env.LOCALAPPDATA || ".", "RedDeportivaTV-dev", "radio-pruebas");
const RELATO = path.join(DIR, "relato.wav");
const NUCLEOS = os.cpus().length;
fs.mkdirSync(DIR, { recursive: true });

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const ahora = () => Date.now();
const r1 = (x) => Math.round(x * 10) / 10;
let errores = 0;
const ok = (c, t, x = "") => { console.log(`${c ? "OK   " : "FALLA"} ${t}${x !== "" ? " — " + x : ""}`); if (!c) errores++; };

/* ---------------- FFmpeg ---------------- */
function buscarFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const w = spawnSync("where", ["ffmpeg"], { encoding: "utf8" });
  if (w.status === 0) return w.stdout.split(/\r?\n/)[0].trim();
  const raiz = path.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Packages");
  for (const d of fs.readdirSync(raiz).filter((x) => x.startsWith("Gyan.FFmpeg"))) {
    const sub = fs.readdirSync(path.join(raiz, d)).find((x) => x.startsWith("ffmpeg-"));
    if (sub) return path.join(raiz, d, sub, "bin", "ffmpeg.exe");
  }
  throw new Error("No se encontró ffmpeg");
}
const FFMPEG = buscarFfmpeg();
const FFPROBE = FFMPEG.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");

/** Los argumentos recomendados para Broadcast Studio (ver docs/RADIO_API_BROADCAST_STUDIO.md). */
function argumentos(kbps, entrada) {
  const canales = kbps <= 64 ? 1 : 2;
  const fuente = entrada === "pitidos"
    // 250 ms de 1 kHz cada 20 s, para medir el retraso
    ? ["-re", "-f", "lavfi", "-i", "aevalsrc=exprs='0.7*sin(2*PI*1000*t)*lt(mod(t\\,20)\\,0.25)':s=44100:c=mono"]
    // relato (voz) + ruido de tribuna, en bucle
    : ["-re", "-stream_loop", "-1", "-i", RELATO, "-f", "lavfi", "-i", "anoisesrc=c=pink:a=0.05:r=44100",
       "-filter_complex", "[0:a]aresample=44100[v];[v][1:a]amix=inputs=2:duration=first:normalize=0[a]", "-map", "[a]"];
  return ["-hide_banner", "-loglevel", "error", "-nostdin", ...fuente,
    "-c:a", "libmp3lame", "-b:a", kbps + "k", "-ac", String(canales), "-ar", "44100",
    "-content_type", "audio/mpeg", "-ice_name", "RedDeportiva Radio", "-ice_public", "0",
    "-rw_timeout", "10000000",          // 10 s sin poder escribir → FFmpeg termina (red caída sin aviso)
    "-f", "mp3", `icecast://source:${CLAVE}@127.0.0.1:${PUERTO}/vivo`];
}
function lanzarFfmpeg(kbps, entrada = "relato") {
  const p = spawn(FFMPEG, argumentos(kbps, entrada), { stdio: ["ignore", "ignore", "pipe"] });
  p.errores = "";
  p.stderr.on("data", (d) => { p.errores += d; });
  p.inicio = ahora();
  p.fin = new Promise((r) => p.on("exit", (codigo) => { p.salida = { codigo, en: ahora() }; r(p.salida); }));
  return p;
}
const matar = (p) => { try { spawnSync("taskkill", ["/F", "/PID", String(p.pid)]); } catch { /* ya terminó */ } };

/* ---------------- servidor ---------------- */
let simulador = null;
let icecast = null;
async function levantarServidor() {
  if (REAL) { icecast = await arrancarIcecast({ burst: Number(arg("burst", 32768)) }); return; }
  simulador = spawn(process.execPath, [path.resolve("radio/icecast-simulado.mjs"), "--puerto", String(PUERTO)], { stdio: ["ignore", "pipe", "pipe"] });
  simulador.conectada = [];
  simulador.stdout.on("data", (d) => { if (/Fuente EXTERNA conectada/.test(String(d))) simulador.conectada.push(ahora()); });
  for (let i = 0; i < 50; i++) { if (await estado().catch(() => null)) return; await esperar(100); }
  throw new Error("El simulador no arrancó");
}
const bajarServidor = () => { if (simulador) { simulador.kill(); simulador = null; } if (icecast) { icecast.detener(); icecast = null; } };
function estado() {
  return new Promise((res, rej) => {
    const q = http.get(BASE_AUDIO + "/status-json.xsl", { timeout: 2000 }, (r) => {
      let t = ""; r.on("data", (d) => { t += d; }); r.on("end", () => {
        try { const s = JSON.parse(t).icestats.source; const src = Array.isArray(s) ? s.find((x) => /\/vivo$/.test(x.listenurl)) : s; res({ activa: !!src, oyentes: src ? src.listeners : 0 }); } catch (e) { rej(e); }
      });
    });
    q.on("error", rej); q.on("timeout", () => q.destroy(new Error("timeout")));
  });
}
async function esperarFuente(activa, maxMs = 20000) {
  const t0 = ahora();
  while (ahora() - t0 < maxMs) { const e = await estado().catch(() => null); if (e && e.activa === activa) return ahora() - t0; await esperar(50); }
  return null;
}

/* ---------------- oyente (como un navegador) ---------------- */
function oyente(archivo) {
  const o = { bytes: 0, primer: null, fin: null, trozos: [] };
  const destino = archivo ? fs.createWriteStream(archivo) : null;
  o.req = http.get(BASE_AUDIO + "/vivo", (r) => {
    o.estado = r.statusCode; o.tipo = r.headers["content-type"];
    r.on("data", (d) => { if (!o.primer) o.primer = ahora(); o.bytes += d.length; o.trozos.push([ahora(), d.length]); if (destino) destino.write(d); });
    r.on("end", () => { o.fin = ahora(); if (destino) destino.end(); });
    r.on("error", () => { o.fin = ahora(); });
  });
  o.req.on("error", () => { o.fin = ahora(); });
  o.cerrar = () => { o.req.destroy(); if (destino) destino.end(); };
  o.kbps = (desde, hasta) => { const b = o.trozos.filter(([t]) => t >= desde && t < hasta).reduce((s, [, n]) => s + n, 0); return (b * 8) / ((hasta - desde) / 1000) / 1000; };
  return o;
}

/* ---------------- CPU y memoria (Windows) ---------------- */
function proceso(pid) {
  const r = spawnSync("powershell", ["-NoProfile", "-Command", `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { "$($p.CPU);$($p.WorkingSet64)" }`], { encoding: "utf8" });
  const [cpu, ram] = r.stdout.trim().split(";").map(Number);
  return { cpu, ram, t: ahora() };
}
const cpuPct = (a, b) => (100 * (b.cpu - a.cpu)) / ((b.t - a.t) / 1000);   // % de UN núcleo

/* ======================= CALIDAD ======================= */
async function calidad() {
  if (!fs.existsSync(RELATO)) throw new Error("Falta " + RELATO + " (se genera con la voz de Windows; ver docs/RADIO_INSTALACION.md)");
  const filas = [];
  for (const kbps of [64, 96, 128]) {
    const f = lanzarFfmpeg(kbps);
    const tFuente = await esperarFuente(true);
    ok(tFuente !== null, `${kbps} kbps: FFmpeg se conecta al servidor`, tFuente + " ms");
    const archivo = path.join(DIR, `muestra-${kbps}kbps.mp3`);
    const o = oyente(archivo);
    await esperar(3000);
    const a = proceso(f.pid);
    const t0 = ahora();
    await esperar(30000);
    const b = proceso(f.pid);
    const real = o.kbps(t0, ahora());
    o.cerrar(); matar(f); await f.fin; await esperarFuente(false);
    const info = JSON.parse(spawnSync(FFPROBE, ["-v", "error", "-show_streams", "-of", "json", archivo], { encoding: "utf8" }).stdout || "{}").streams?.[0] || {};
    const dec = spawnSync(FFMPEG, ["-v", "error", "-i", archivo, "-f", "null", "-"], { encoding: "utf8" });
    const erroresDec = dec.stderr.split(/\r?\n/).filter(Boolean).length;
    const fila = { kbps, real_kbps: r1(real), codec: info.codec_name, hz: Number(info.sample_rate), canales: info.channels,
      cpu_nucleo_pct: r1(cpuPct(a, b)), cpu_total_pct: r1(cpuPct(a, b) / NUCLEOS), ram_mb: r1(b.ram / 1048576),
      mb_por_hora_oyente: Math.round((real * 1000 / 8) * 3600 / 1e6), errores_decodificacion: erroresDec, muestra: archivo };
    filas.push(fila);
    ok(Math.abs(real - kbps) / kbps < 0.05, `${kbps} kbps: el oyente recibe el bitrate pedido`, r1(real) + " kbps");
    ok(info.codec_name === "mp3" && Number(info.sample_rate) === 44100, `${kbps} kbps: MP3 44,1 kHz (lo reproducen todos los navegadores)`, `${info.codec_name} ${info.sample_rate} Hz ${info.channels} canal(es)`);
    ok(erroresDec <= 1, `${kbps} kbps: se decodifica sin errores`, erroresDec + " avisos (el 1.º cuadro puede llegar cortado)");
  }
  console.table(filas.map(({ muestra, ...x }) => x));
  console.log("Muestras para escuchar:\n  " + filas.map((x) => x.muestra).join("\n  "));
  return { calidad: filas };
}

/* ======================= LATENCIA ======================= */
async function latencia() {
  const { abrir, BASE } = await import("../navegador.mjs");
  const filas = [];
  for (const kbps of [64, 96, 128]) {
    const conexAntes = simulador ? simulador.conectada.length : 0;
    const f = lanzarFfmpeg(kbps, "pitidos");
    await esperarFuente(true);
    f.conectada = ahora() - 25;   // ±25 ms (sondeo cada 50 ms)
    // Los oyentes reales entran con el partido empezado: el servidor ya tiene su ráfaga (burst) llena
    await esperar(Number(arg("espera", 0)) * 1000);
    // Momento en que FFmpeg empezó a mandar (t = 0 del audio)
    let t0 = simulador && simulador.conectada.length > conexAntes ? simulador.conectada.at(-1) : null;
    if (t0 === null) t0 = f.conectada || f.inicio;
    const { contexto, cerrar } = await abrir();
    const p = await contexto.newPage();
    // Icecast real no manda CORS: la página de medición la sirve el propio Icecast (mismo origen)
    await p.goto(REAL ? BASE_AUDIO + "/prueba-rdtv.html" : BASE + "/404-prueba-latencia").catch(() => {});
    const r = await p.evaluate(async (url) => {
      const a = new Audio(); if (!url.startsWith(location.origin)) a.crossOrigin = "anonymous"; a.src = url; a.preload = "none";
      const ctx = new AudioContext(); const src = ctx.createMediaElementSource(a); const an = ctx.createAnalyser();
      an.fftSize = 512; src.connect(an); an.connect(ctx.destination);
      await ctx.resume();
      const pedido = Date.now(); await a.play(); const sonando = Date.now();
      const buf = new Float32Array(an.fftSize); const pitidos = []; let fuerte = 0; let pico = 0;
      await new Promise((fin) => {
        const iv = setInterval(() => {
          an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const rms = Math.sqrt(s / buf.length);
          pico = Math.max(pico, rms);
          const t = Date.now();
          if (rms > 0.15 && t - fuerte > 1500) pitidos.push(t);   // comienzo de un pitido
          if (rms > 0.05) fuerte = t;
          if (pitidos.length >= 2) { clearInterval(iv); fin(); }
        }, 5);
        setTimeout(() => { clearInterval(iv); fin(); }, 50000);
      });
      a.pause(); return { pedido, sonando, pitidos, pico, estadoCtx: ctx.state };
    }, BASE_AUDIO + "/vivo");
    await cerrar(); matar(f); await f.fin; await esperarFuente(false);
    // Cada pitido salió de FFmpeg en t0 + 20·k; k = el múltiplo de 20 s más cercano por debajo
    const retrasos = r.pitidos.map((w) => { const k = Math.floor((w - t0) / 20000); return (w - (t0 + k * 20000)) / 1000; });
    const fila = { kbps, entra_a_los_s: Number(arg("espera", 0)), pico_rms: Math.round(r.pico * 100) / 100, ctx: r.estadoCtx, arranque_reproductor_s: r1((r.sonando - r.pedido) / 1000), retraso_s: retrasos.map(r1).join(" / ") || "sin pitidos" };
    filas.push(fila);
    ok(retrasos.length === 2, `${kbps} kbps: se detectan los pitidos en Edge`, fila.retraso_s);
  }
  console.table(filas);
  return { latencia: filas, servidor: REAL ? "Icecast real" : "simulado (sin ráfaga inicial; Icecast real suma su burst-size)" };
}

/* ======================= FALLAS ======================= */
// Supervisor: lo que Broadcast Studio debe hacer. Si FFmpeg termina sin que el operador lo pida,
// lo vuelve a lanzar con espera creciente 2 → 4 → 8 → 15 s (máximo), y vuelve a 2 s tras 60 s estable.
function supervisor(kbps) {
  const s = { activo: true, reinicios: [], esperaS: 2, proc: null };
  const lanzar = () => {
    if (!s.activo) return;
    s.proc = lanzarFfmpeg(kbps);
    const estable = setTimeout(() => { s.esperaS = 2; }, 60000);
    s.proc.fin.then((salida) => {
      clearTimeout(estable);
      if (!s.activo) return;
      s.reinicios.push({ ...salida, espera: s.esperaS, error: s.proc.errores.trim().split(/\r?\n/).pop() });
      setTimeout(lanzar, s.esperaS * 1000);
      s.esperaS = Math.min(15, s.esperaS * 2);
    });
  };
  lanzar();
  s.detener = () => { s.activo = false; if (s.proc) matar(s.proc); };
  return s;
}

async function fallas() {
  const { abrir, BASE } = await import("../navegador.mjs");
  const sql = (q) => spawnSync(process.execPath, ["ejecutar-sql.mjs", "--sql", q], { encoding: "utf8" });
  // La radio de PRUEBAS apunta a este servidor durante la prueba
  sql(`update public.radio set habilitada = true, audio_url = '${BASE_AUDIO}/vivo', estado_url = '${BASE_AUDIO}/status-json.xsl' where id = 1`);
  const res = {};
  const sup = supervisor(96);
  const enVivo = () => fetch(BASE + "/api/en-vivo", { cache: "no-store" }).then((r) => r.json()).then((d) => !!(d.radio && d.radio.al_aire)).catch(() => null);
  const hasta = async (fn, valor, maxMs) => { const t0 = ahora(); while (ahora() - t0 < maxMs) { if ((await fn()) === valor) return ahora() - t0; await esperar(200); } return null; };
  const { contexto, cerrar } = await abrir();
  const p = await contexto.newPage();
  try {
    ok((await esperarFuente(true)) !== null, "FFmpeg (supervisado) al aire");
    const tInicio = await hasta(enVivo, true, 15000);
    res.inicio = { web_al_aire_ms: tInicio };
    ok(tInicio !== null, "Inicio: la web muestra «al aire» (local, sin caché)", tInicio + " ms");
    await p.goto(BASE + "/radio/");
    await p.locator("[data-radio-pagina] [data-rr-accion='alternar']").click();
    const reproductor = () => p.evaluate(() => { const a = document.querySelector("#rdtv-radio audio, audio"); return { fase: window.RDTVRadio && window.RDTVRadio.estado().fase, t: a ? a.currentTime : -1 }; });
    const avanzando = async (maxMs) => {
      const t0 = ahora(); let previo = (await reproductor()).t;
      while (ahora() - t0 < maxMs) { await esperar(1000); const r = await reproductor(); if (r.fase === "sonando" && r.t > previo + 0.5) return ahora() - t0; previo = r.t; }
      return null;
    };
    ok((await avanzando(15000)) !== null, "El reproductor de /radio/ suena con el MP3 de FFmpeg (Edge)");

    // 1. FFmpeg se cierra de golpe (proceso terminado)
    let t = ahora(); matar(sup.proc);
    const cae = await esperarFuente(false, 10000);
    res.ffmpeg_cerrado = { servidor_detecta_ms: cae };
    ok(cae !== null && cae < 3000, "FFmpeg cerrado: el servidor lo detecta enseguida", cae + " ms");
    const vuelve = await esperarFuente(true, 20000);
    res.ffmpeg_cerrado.supervisor_reconecta_s = vuelve === null ? null : r1((ahora() - t) / 1000);
    ok(vuelve !== null, "El supervisor relanza FFmpeg solo", res.ffmpeg_cerrado.supervisor_reconecta_s + " s");
    const rec1 = await avanzando(30000);
    res.ffmpeg_cerrado.reproductor_vuelve_s = rec1 === null ? null : r1((ahora() - t) / 1000);
    ok(rec1 !== null, "El reproductor vuelve a sonar SIN tocar nada", res.ffmpeg_cerrado.reproductor_vuelve_s + " s desde el corte");

    // 2. El servidor de radio se cae 12 s
    {
      t = ahora(); bajarServidor();
      const salida = await Promise.race([sup.proc.fin, esperar(15000).then(() => null)]);
      res.servidor_caido = { ffmpeg_detecta_ms: salida ? salida.en - t : null };
      ok(salida !== null, "Servidor caído: FFmpeg termina con error (lo detecta)", res.servidor_caido.ffmpeg_detecta_ms + " ms");
      const fuera = await hasta(enVivo, false, 20000);
      ok(fuera !== null, "La web deja de mostrar «al aire» (local, sin caché)", fuera + " ms");
      await esperar(Math.max(0, 12000 - (ahora() - t)));
      await levantarServidor();
      const t2 = ahora();
      const otra = await esperarFuente(true, 30000);
      res.servidor_caido.ffmpeg_reconecta_tras_volver_s = otra === null ? null : r1((ahora() - t2) / 1000);
      ok(otra !== null, "Al volver el servidor, FFmpeg se reconecta solo", res.servidor_caido.ffmpeg_reconecta_tras_volver_s + " s");
      const rec2 = await avanzando(45000);
      res.servidor_caido.reproductor_vuelve_s = rec2 === null ? null : r1((ahora() - t2) / 1000);
      ok(rec2 !== null, "El reproductor vuelve a sonar solo", res.servidor_caido.reproductor_vuelve_s + " s desde que volvió el servidor");

      // 3. Red congelada (sin aviso): el servidor deja de leer (solo simulado: Icecast real no tiene ese control)
      if (!REAL) {
      t = ahora();
      await fetch(BASE_AUDIO + "/_control/congelar-fuente", { method: "POST" });
      const sal3 = await Promise.race([sup.proc.fin, esperar(40000).then(() => null)]);
      res.red_congelada = { ffmpeg_detecta_s: sal3 ? r1((sal3.en - t) / 1000) : null };
      ok(sal3 !== null, "Red congelada: FFmpeg se da cuenta por -rw_timeout", res.red_congelada.ffmpeg_detecta_s + " s");
      const otra3 = await esperarFuente(true, 40000);
      res.red_congelada.de_nuevo_al_aire_s = otra3 === null ? null : r1((ahora() - t) / 1000);
      ok(otra3 !== null, "Después vuelve al aire solo", res.red_congelada.de_nuevo_al_aire_s + " s desde el corte");
      }
    }
    res.reinicios = sup.reinicios.map((x) => ({ codigo: x.codigo, espera_s: x.espera, error: x.error }));
    console.log(JSON.stringify(res, null, 2));
  } finally {
    sup.detener(); await cerrar();
    sql(`update public.radio set habilitada = false, audio_url = 'http://127.0.0.1:8150/vivo', estado_url = 'http://127.0.0.1:8150/status-json.xsl' where id = 1`);
  }
  return { fallas: res };
}

/* ======================= LARGA ======================= */
async function larga() {
  const minutos = Number(arg("minutos", 60));
  const f = lanzarFfmpeg(96);
  await esperarFuente(true);
  const o = oyente(null);
  await esperar(5000);
  const muestras = []; const t0 = ahora(); let previo = proceso(f.pid); let previoT = ahora();
  while (ahora() - t0 < minutos * 60000 && !f.salida && !o.fin) {
    await esperar(30000);
    const pr = proceso(f.pid); const sim = simulador ? proceso(simulador.pid) : icecast ? proceso(icecast.proceso.pid) : null;
    muestras.push({ min: r1((ahora() - t0) / 60000), kbps: r1(o.kbps(previoT, ahora())), cpu_nucleo_pct: r1(cpuPct(previo, pr)), ffmpeg_mb: r1(pr.ram / 1048576), servidor_mb: sim ? r1(sim.ram / 1048576) : null });
    previo = pr; previoT = ahora();
    fs.writeFileSync(path.join(DIR, "larga.json"), JSON.stringify(muestras, null, 1));
  }
  const corrio = (ahora() - t0) / 60000;
  ok(!f.salida && !o.fin, "Sin cortes durante toda la prueba", r1(corrio) + " min");
  const k = muestras.map((m) => m.kbps); const ram = muestras.map((m) => m.ffmpeg_mb);
  ok(Math.min(...k) > 90 && Math.max(...k) < 102, "Bitrate estable", `mín ${Math.min(...k)} / máx ${Math.max(...k)} kbps`);
  ok(Math.max(...ram) - ram[0] < 20, "Sin fuga de memoria en FFmpeg", `${ram[0]} → ${Math.max(...ram)} MB`);
  o.cerrar(); matar(f);
  return { larga: { minutos: r1(corrio), muestras: muestras.length, kbps_min: Math.min(...k), kbps_max: Math.max(...k), ffmpeg_mb_inicio: ram[0], ffmpeg_mb_max: Math.max(...ram), cpu_nucleo_pct_prom: r1(muestras.reduce((s, m) => s + m.cpu_nucleo_pct, 0) / muestras.length) } };
}

/* ======================= CARGA ======================= */
// N oyentes a la vez (conexiones reales) para ver CPU/RAM del servidor y que todos reciban el bitrate.
async function carga() {
  const n = Number(arg("oyentes", 150));
  const f = lanzarFfmpeg(96);
  await esperarFuente(true);
  const pid = simulador ? simulador.pid : icecast.proceso.pid;
  const base = proceso(pid);
  const oyentes = [];
  for (let i = 0; i < n; i++) { oyentes.push(oyente(null)); if (i % 25 === 24) await esperar(200); }
  await esperar(5000);
  const e = await estado();
  const a = proceso(pid); const t0 = ahora();
  await esperar(30000);
  const b = proceso(pid);
  const k = oyentes.map((o) => o.kbps(t0, ahora()));
  const vivos = oyentes.filter((o) => !o.fin && o.estado === 200).length;
  oyentes.forEach((o) => o.cerrar()); matar(f); await f.fin;
  const r = { oyentes: n, conectados: vivos, servidor_ve: e.oyentes, kbps_min: r1(Math.min(...k)), kbps_prom: r1(k.reduce((x, y) => x + y, 0) / n),
    salida_mbit: r1(k.reduce((x, y) => x + y, 0) / 1000), cpu_servidor_nucleo_pct: r1(cpuPct(a, b)), ram_servidor_mb_antes: r1(base.ram / 1048576), ram_servidor_mb: r1(b.ram / 1048576),
    kb_ram_por_oyente: r1((b.ram - base.ram) / 1024 / n) };
  console.table([r]);
  ok(vivos === n && e.oyentes === n, `${n} oyentes conectados y contados por el servidor`, `${vivos} / ${e.oyentes}`);
  ok(Math.min(...k) > 90, "Todos reciben el audio completo", `mín ${r.kbps_min} kbps`);
  return { carga: r };
}

/* ======================= principal ======================= */
console.log(`FFmpeg: ${FFMPEG}\nServidor: ${REAL ? "Icecast REAL" : "SIMULADO"} en ${BASE_AUDIO} · ${NUCLEOS} núcleos lógicos`);
console.log(spawnSync(FFMPEG, ["-version"], { encoding: "utf8" }).stdout.split(/\r?\n/)[0]);
let salida = {};
try {
  await levantarServidor();
  salida = await ({ calidad, latencia, fallas, larga, carga }[MODO] || (() => { throw new Error("Modo desconocido: " + MODO); }))();
} catch (e) { errores++; console.log("FALLA (excepción): " + e.message.split("\n")[0]); }
finally { bajarServidor(); }
fs.writeFileSync(path.join(DIR, `resultado-${MODO}-${REAL ? "icecast" : "simulado"}.json`), JSON.stringify({ fecha: new Date().toISOString(), ...salida }, null, 2));
console.log(errores ? `${errores} fallas` : "todo bien");
process.exit(errores ? 1 : 0);
