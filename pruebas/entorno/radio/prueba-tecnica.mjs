// PRUEBA TÉCNICA real de RedDeportiva Radio, de punta a punta y desde Internet:
//   FFmpeg (voz «Prueba técnica» generada en esta PC) → Caster.fm gratuito → API /api/radio/control → base → web pública.
// Hace lo mismo que Broadcast Studio 1.12.0 (partido, marcador, reloj, habilitar, latido cada 30 s) y comprueba con un
// navegador limpio (sin sesión) lo que ve cualquier persona. Al terminar deja la radio APAGADA y FFmpeg detenido.
//
//   node radio/prueba-tecnica.mjs --web https://radio-en-vivo.reddeportivatv.pages.dev --entorno pruebas
//   node radio/prueba-tecnica.mjs --web https://lareddeportivatv.com --entorno produccion
//
// Claves (nunca se muestran ni se guardan en archivos):
//   · pruebas: crea una clave rdtvp_ temporal en la base de PRUEBAS y la revoca al terminar.
//   · produccion: lee la clave rdtvr_ del Administrador de credenciales (RDTV-PruebaTecnica / radio-api-produccion).
//   · contraseña de emisión y token de Caster: los de la cuenta gratuita (RDTV-CasterPrueba), igual que hasta ahora.
// Opciones: --sin-corte (no prueba el aviso de reconexión) · --dejar-caster (no apaga el servidor de Caster)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { CFG, ESTADO, servidor, encender, apagar, tokenPublico } from "./caster-servidor.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d = null) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const WEB = (arg("web") || "").replace(/\/+$/, "");
const ENTORNO = arg("entorno");
if (!/^https:\/\//.test(WEB) || !["pruebas", "produccion"].includes(ENTORNO)) { console.error("Uso: --web https://… --entorno pruebas|produccion"); process.exit(2); }
if (ENTORNO === "produccion" && !/^https:\/\/(www\.)?lareddeportivatv\.com$/.test(WEB)) { console.error("En producción la web es https://lareddeportivatv.com"); process.exit(2); }
const SIN_CORTE = process.argv.includes("--sin-corte");
const SALIDA = path.resolve(AQUI, "../../../docs/radio-prueba-tecnica", ENTORNO);
fs.mkdirSync(SALIDA, { recursive: true });
const TMP = path.join(process.env.LOCALAPPDATA, "RedDeportivaTV-dev", "radio-pruebas");
fs.mkdirSync(TMP, { recursive: true });
const BS = "C:/Users/toggl/Documents/RedDeportivaTV-BroadcastStudio";
const { leerCredencial } = await import("file:///" + BS + "/servidor/proteccion-windows.mjs");

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const seg = () => ((Date.now() - t0) / 1000).toFixed(0).padStart(4) + " s";
const res = { web: WEB, entorno: ENTORNO, fecha: new Date().toISOString(), pruebas: [], medidas: {} };
const ok = (c, t, d = "") => { res.pruebas.push({ ok: Boolean(c), prueba: t, detalle: d }); console.log(`${seg()}  ${c ? "✔" : "✘"} ${t}${d ? " · " + d : ""}`); };
const log = (t) => console.log(`${seg()}  · ${t}`);
async function hasta(fn, ms, paso = 1000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return Date.now() - t; } catch { /* */ } await esperar(paso); } return null; }

/* ---------- Clave de la API ---------- */
let clave = null, idClavePruebas = null, ejecutarPruebas = null;
if (ENTORNO === "pruebas") {
  ({ ejecutar: ejecutarPruebas } = await import("../ejecutar-sql.mjs"));
  clave = "rdtvp_" + crypto.randomBytes(32).toString("hex");
  const huella = crypto.createHash("sha256").update(clave, "utf8").digest("hex");
  const r = await ejecutarPruebas(`insert into private.radio_claves (nombre, huella, prefijo) values ('Prueba técnica (temporal)', '${huella}', '${clave.slice(0, 12)}') returning id`);
  idClavePruebas = r.rows[0].id;
} else {
  process.env.RDTV_CREDENCIAL_PREFIJO = "RDTV-PruebaTecnica";
  clave = await leerCredencial("radio-api-produccion");
  process.env.RDTV_CREDENCIAL_PREFIJO = "RDTV-CasterPrueba";
  if (!/^rdtvr_[0-9a-f]{64}$/.test(clave || "")) { console.error("Falta la clave de producción para la prueba técnica (RDTV-PruebaTecnica / radio-api-produccion)."); process.exit(3); }
}
async function api(accion, datos = {}) {
  const r = await fetch(WEB + "/api/radio/control", { method: accion === "estado" ? "GET" : "POST",
    headers: { Authorization: "Bearer " + clave, "Content-Type": "application/json" },
    body: accion === "estado" ? undefined : JSON.stringify({ accion, datos }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`API ${accion}: HTTP ${r.status} ${j.error || ""}`);
  return j;
}
async function publico() {
  const r = await fetch(WEB + "/api/en-vivo", { cache: "no-store", signal: AbortSignal.timeout(15000) });
  return (await r.json()).radio;
}

/* ---------- Audio de la prueba: voz «Prueba técnica» generada con Windows ---------- */
const VOZ = path.join(TMP, "prueba-tecnica.wav");
if (!fs.existsSync(VOZ)) {
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ` +
    `$v = $s.GetInstalledVoices() | ? { $_.VoiceInfo.Culture.Name -like 'es*' } | select -First 1; if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }; ` +
    `$s.Rate = -1; $s.SetOutputToWaveFile('${VOZ.replace(/'/g, "''")}'); ` +
    `$s.Speak('Prueba técnica de RedDeportiva Radio. Esto es una prueba técnica. No es una transmisión de un partido.'); $s.Dispose()`;
  execFileSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
}
const FFMPEG = (() => { try { return execFileSync("where", ["ffmpeg"], { encoding: "utf8" }).split(/\r?\n/)[0].trim(); } catch { return "ffmpeg"; } })();
let ffmpeg = null;
async function emitir() {
  const pass = await leerCredencial("radio-icecast-pruebas");
  if (!pass) throw new Error("Falta la contraseña de emisión de Caster");
  const montaje = "/" + String(CFG.montaje).replace(/^\/+/, "");
  const url = `icecast://${encodeURIComponent(CFG.usuario || "source")}:${encodeURIComponent(pass)}@${CFG.host}:${Number(CFG.puerto)}${montaje}`;
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-re", "-stream_loop", "-1", "-i", VOZ,
    "-af", "apad=pad_dur=2", "-c:a", "libmp3lame", "-b:a", "96k", "-ac", "1", "-ar", "44100",
    "-metadata", "title=PRUEBA TÉCNICA · RedDeportiva Radio", "-content_type", "audio/mpeg",
    "-ice_name", "RedDeportiva Radio · PRUEBA TÉCNICA", "-ice_description", "PRUEBA TÉCNICA", "-ice_public", "0",
    ...(CFG.tls ? ["-tls", "1"] : []), "-rw_timeout", "10000000", "-f", "mp3", url];
  ffmpeg = spawn(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  ffmpeg.stderr.on("data", (b) => { const t = String(b).replace(/icecast:\/\/[^@\s]*@/gi, "icecast://***@").trim(); if (t) log("ffmpeg: " + t.slice(0, 160)); });
  ffmpeg.on("exit", () => { ffmpeg = null; });
}
function cortar() { if (ffmpeg) { try { ffmpeg.kill(); } catch { /* */ } } }

/* ---------- Latido como Broadcast Studio ---------- */
let latido = null, inicioAire = 0;
const pad = (n) => String(n).padStart(2, "0");
const duracion = () => { const s = Math.floor((Date.now() - inicioAire) / 1000); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
async function avisar() { await api("latido", { estado: ffmpeg ? `FFmpeg ok · 96 kbps · ${duracion()}` : "Reconectando · se cortó la emisión" }).catch((e) => log("latido: " + e.message)); }

/* ---------- Navegador limpio (como cualquier visitante) ---------- */
const nav = await chromium.launch({ channel: "msedge", headless: true });
const ctxPc = await nav.newContext({ viewport: { width: 1366, height: 800 }, locale: "es-PY", timezoneId: "America/Asuncion" });
const ctxCel = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "es-PY", timezoneId: "America/Asuncion",
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
const errores = [];
const pagina = async (ctx, ruta) => { const p = await ctx.newPage(); p.on("pageerror", (e) => errores.push(ruta + ": " + e.message)); await p.goto(WEB + ruta, { waitUntil: "load", timeout: 45000 }); return p; };
const texto = (p) => p.locator("body").innerText();
const fase = (p) => p.locator('[data-rr="conexion"]').first().getAttribute("data-fase").catch(() => null);
const alAire = async (p) => ["aire", "vivo", "espera"].includes(await fase(p));
const fotos = async (p, nombre) => { await p.screenshot({ path: path.join(SALIDA, nombre + ".png") }); log("captura " + nombre + ".png"); };

let fallaGrave = null;
try {
  /* 0. Antes: la web pública responde y la radio está apagada */
  for (const r of ["/", "/radio/", "/noticias/", "/coberturas/"]) {
    const x = await fetch(WEB + r, { signal: AbortSignal.timeout(20000) }).catch(() => null);
    ok(x && x.status === 200, `HTTPS ${r} responde 200`, x ? String(x.status) : "sin respuesta");
  }
  const antes = await publico();
  ok(antes && antes.al_aire === false, "Antes de empezar la radio está fuera del aire");
  const pRadio = await pagina(ctxPc, "/radio/");
  ok(await hasta(async () => /no estamos al aire/i.test(await texto(pRadio)) && !(await alAire(pRadio)), 20000) !== null, "/radio/ dice claramente que no estamos al aire", String(await fase(pRadio)));
  await fotos(pRadio, "1-radio-fuera-del-aire-computadora");
  const pCelRadio = await pagina(ctxCel, "/radio/");
  await fotos(pCelRadio, "1-radio-fuera-del-aire-celular");

  /* 1. Servidor de Caster y configuración (en pruebas la pone el guion; en producción, el panel) */
  const enc = await encender(); log(enc.yaEstaba ? "Caster ya estaba encendido" : "Caster encendido");
  if (ENTORNO === "pruebas") {
    const pub = await tokenPublico(); if (!pub) throw new Error("Sin token público de Caster");
    await ejecutarPruebas(`drop table if exists private._radio_antes_prueba; create table private._radio_antes_prueba as select * from public.radio where id = 1;
      update public.radio set audio_url = 'https://www.caster.fm/reproductor/${pub.replace(/[^A-Za-z0-9_-]/g, "")}', estado_url = '${ESTADO}',
        montaje = '/${String(CFG.montaje).replace(/[^A-Za-z0-9._-]/g, "")}', habilitada = false, partido_id = null where id = 1`);
  }

  /* 2. Datos del partido como Broadcast Studio (claramente PRUEBA TÉCNICA) */
  await api("partido", { partido_id: null, local: "Equipo A", visitante: "Equipo B", titulo: "PRUEBA TÉCNICA" });
  await api("marcador", { local: 0, visitante: 0 });
  await api("reloj", { accion: "fijar", segundos: 0, periodo: "1T" });
  ok(true, "API de control: partido, marcador y reloj aceptados");

  /* 3. Emitir: FFmpeg → Caster; habilitar solo cuando Caster confirma la fuente (como BS 1.12.0) */
  await emitir();
  const tFuente = await hasta(async () => (await servidor()).fuente, 45000, 1500);
  ok(tFuente !== null, "Caster recibe el audio de la prueba", tFuente !== null ? `${(tFuente / 1000).toFixed(1)} s` : "no llegó");
  if (tFuente === null) throw new Error("Caster no recibió el audio");
  inicioAire = Date.now();
  await api("habilitar", { habilitada: true });
  const tHab = Date.now();
  await esperar(500); await avisar();
  latido = setInterval(avisar, 30000);
  await api("reloj", { accion: "iniciar" });

  /* 4. Detección del inicio, sin recargar */
  const tBase = await hasta(async () => (await publico()).al_aire === true, 60000, 2000);
  ok(tBase !== null, "La base confirma «al aire»", tBase !== null ? `${((Date.now() - tHab) / 1000).toFixed(0)} s desde «Emitir»` : "no");
  const tPag = await hasta(async () => /Equipo A/i.test(await texto(pRadio)) && await alAire(pRadio), 60000, 1000);
  ok(tPag !== null, "/radio/ abierta pasa sola a EN VIVO (sin recargar)", `${((Date.now() - tHab) / 1000).toFixed(0)} s desde «Emitir»`);
  res.medidas.inicioS = Math.round((Date.now() - tHab) / 1000);
  await hasta(async () => (await publico()).servidor === "ok", 45000, 3000);
  const d = await publico();
  ok(d.servidor === "ok", "La base consulta a Caster por su cuenta (sondeo)", `servidor: ${d.servidor} · oyentes: ${d.oyentes}`);
  ok(d.titulo === "PRUEBA TÉCNICA" && d.local === "Equipo A" && Array.isArray(d.marcador) && d.marcador.join("-") === "0-0", "Datos públicos: título, equipos y marcador");
  ok(/caster\.fm\/reproductor\//.test(d.audio_url || ""), "La web usa el reproductor OFICIAL de Caster (sin enlace directo del audio)");
  await fotos(pRadio, "2-radio-en-vivo-computadora");
  await hasta(async () => /Equipo A/.test(await texto(pCelRadio)), 40000);
  await fotos(pCelRadio, "2-radio-en-vivo-celular");
  const pInicio = await pagina(ctxCel, "/");
  ok(await hasta(async () => /Escuchar en vivo/i.test(await texto(pInicio)), 30000) !== null, "Portada: «Escuchar en vivo» en celular");
  await fotos(pInicio, "3-portada-en-vivo-celular");
  const pNot = await pagina(ctxCel, "/noticias/");
  ok(await hasta(async () => pNot.locator("[data-rr-cinta]").isVisible(), 20000) !== null, "Otras secciones: cinta «RADIO EN VIVO»");
  await fotos(pNot, "4-noticias-cinta-celular");

  /* 5. Marcador y período cambian solos */
  await api("marcador", { local: 1, visitante: 0 });
  const tGol = Date.now();
  const vioGol = await hasta(async () => /\b1\s*[-–:]?\s*0\b/.test((await pRadio.locator('[data-rr="marcador"]').innerText().catch(() => "")) || await texto(pRadio)), 60000, 1000);
  ok(vioGol !== null, "Un gol se ve en /radio/ sin recargar", `${((Date.now() - tGol) / 1000).toFixed(0)} s (incluye el atraso del marcador)`);
  res.medidas.golS = Math.round((Date.now() - tGol) / 1000);
  await api("periodo", { periodo: "2T" });
  ok(await hasta(async () => /2T/.test(await texto(pRadio)), 45000) !== null, "El período cambia solo (2T)");

  /* 6. Escuchar con el reproductor oficial y navegar sin cortar */
  const boton = pRadio.locator('[data-rr-accion="alternar"]').first();
  if (await boton.isVisible().catch(() => false)) {
    await boton.click();
    const iframe = await hasta(async () => (await pRadio.locator('#rdtv-radio [data-rr="externo"] iframe').count()) > 0, 20000);
    ok(iframe !== null, "«Escuchar» abre el reproductor oficial de Caster");
    const link = pRadio.locator('a[href^="/noticias"]:visible').first();
    if (await link.count()) {
      await link.click().catch(() => {});
      await esperar(3000);
      const sigue = await pRadio.locator('#rdtv-radio [data-rr="externo"] iframe').count();
      ok(sigue > 0 && /\/noticias\/?$/.test(pRadio.url()), "Navegar a Noticias no cierra el reproductor", pRadio.url());
    }
    await fotos(pRadio, "5-navegando-con-reproductor-computadora");
  } else ok(false, "Botón «Escuchar» visible en /radio/");

  /* 7. Corte y vuelta: aviso «La transmisión se restableció» */
  if (!SIN_CORTE) {
    cortar(); await avisar();
    const tCorte = Date.now();
    const vioCorte = await hasta(async () => (await publico()).al_aire === false, 60000, 2000);
    ok(vioCorte !== null, "El corte se detecta (fuera del aire, sin estado falso)", vioCorte !== null ? `${((Date.now() - tCorte) / 1000).toFixed(0)} s` : "");
    await emitir();
    await hasta(async () => (await servidor()).fuente, 45000, 1500);
    await avisar();
    const aviso = await hasta(async () => pRadio.locator(".rr-aviso-vuelta").isVisible().catch(() => false) || /Volvió/.test(await pRadio.locator(".rr-mini").innerText().catch(() => "")), 150000, 1000);
    ok(aviso !== null, "Al volver aparece el aviso de reconexión", aviso !== null ? `${((Date.now() - tCorte) / 1000).toFixed(0)} s desde el corte` : "");
    await fotos(pRadio, "6-aviso-reconexion-computadora");
  }

  /* 8. Terminar como Broadcast Studio: apagar y detener */
  clearInterval(latido); latido = null;
  await api("habilitar", { habilitada: false });
  cortar();
  await api("latido", { estado: "Detenida" }).catch(() => {});
  const tFin = Date.now();
  const finBase = await hasta(async () => (await publico()).al_aire === false, 30000, 2000);
  ok(finBase !== null, "Al terminar la base pasa a fuera del aire", `${((Date.now() - tFin) / 1000).toFixed(0)} s`);
  const pFin = await pagina(ctxPc, "/radio/");
  ok(await hasta(async () => /no estamos al aire/i.test(await texto(pFin)) && !(await alAire(pFin)), 45000) !== null, "/radio/ vuelve a «no estamos al aire»");
  const pNot2 = await pagina(ctxPc, "/noticias/");
  await esperar(4000);
  ok(await pNot2.locator("[data-rr-cinta]").count() === 0, "Ya no hay cinta «RADIO EN VIVO»");
  res.medidas.finS = Math.round((Date.now() - tFin) / 1000);
  await fotos(pFin, "7-radio-terminada-computadora");
  ok(errores.length === 0, "Sin errores de JavaScript en la web", errores.slice(0, 3).join(" | "));
} catch (e) {
  fallaGrave = e; ok(false, "La prueba terminó antes de tiempo", e.message);
} finally {
  if (latido) clearInterval(latido);
  try { await api("habilitar", { habilitada: false }); } catch (e) { log("¡No se pudo apagar por la API!: " + e.message); }
  // Sin rastros de la prueba: equipos, título, marcador, período y reloj vacíos.
  try { await api("partido", { partido_id: null, local: null, visitante: null, titulo: null }); await api("marcador", { local: null, visitante: null }); await api("reloj", { accion: "ocultar" }); await api("periodo", { periodo: null }); log("datos de la prueba borrados"); } catch (e) { log("no se pudieron borrar los datos de la prueba: " + e.message); }
  cortar();
  await esperar(2000);
  if (ENTORNO === "pruebas") {
    try {
      await ejecutarPruebas(`update private.radio_claves set revocada_en = now() where id = '${idClavePruebas}'`);
      log("clave temporal revocada");
      await ejecutarPruebas(`update public.radio r set habilitada = false, audio_url = a.audio_url, estado_url = a.estado_url, montaje = a.montaje, local = a.local, visitante = a.visitante, titulo = a.titulo, partido_id = a.partido_id, marcador_local = a.marcador_local, marcador_visitante = a.marcador_visitante, periodo = a.periodo from private._radio_antes_prueba a where r.id = 1; drop table private._radio_antes_prueba;`);
      log("radio de PRUEBAS restaurada (apagada)");
    } catch (e) { log("no se pudo revocar la clave temporal: " + e.message); }
  }
  if (!process.argv.includes("--dejar-caster")) {
    for (let i = 0; i < 10 && (await servidor()).fuente; i++) await esperar(3000);
    try { await apagar(); log("Caster apagado"); } catch (e) { log("Caster: " + e.message); }
  }
  await nav.close().catch(() => {});
  const mal = res.pruebas.filter((x) => !x.ok).length;
  fs.writeFileSync(path.join(SALIDA, "resultado.json"), JSON.stringify(res, null, 2));
  console.log(`\n${res.pruebas.length - mal}/${res.pruebas.length} correctas · medidas: ${JSON.stringify(res.medidas)}`);
  process.exit(mal || fallaGrave ? 1 : 0);
}
