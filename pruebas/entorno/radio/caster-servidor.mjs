// Servidor gratuito de Caster.fm: ver, encender o apagar con la API oficial (la misma que usa Broadcast Studio).
//   node radio/caster-servidor.mjs estado | encender | apagar
// Usa el token privado guardado en el Administrador de credenciales de Windows (nunca se muestra).
// Datos públicos del servidor (host, puerto, montaje): %LOCALAPPDATA%\RedDeportivaTV-dev\bs-caster\config.json.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

process.env.RDTV_CREDENCIAL_PREFIJO ??= "RDTV-CasterPrueba";
const BS = "C:/Users/toggl/Documents/RedDeportivaTV-BroadcastStudio";
const { leerCredencial } = await import("file:///" + BS + "/servidor/proteccion-windows.mjs");
export const CFG = JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA, "RedDeportivaTV-dev", "bs-caster", "config.json"), "utf8")).radio.pruebas.icecast;
export const ESTADO = `https://${CFG.host}:${CFG.puerto}/status-json.xsl`;
const HUB = "https://hub.cloud.caster.fm";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function hub(metodo, ruta) {
  const t = await leerCredencial("radio-caster-pruebas");
  if (!t) throw new Error("No está guardado el token de Caster");
  const r = await fetch(HUB + ruta, { method: metodo, headers: { Authorization: `Bearer ${t}`, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  return { codigo: r.status, json: await r.json().catch(() => null) };
}
export async function tokenPublico() { return (await hub("GET", "/private/checkToken")).json?.public_token || null; }
export async function servidor() {
  try {
    const j = await (await fetch(ESTADO, { signal: AbortSignal.timeout(6000), cache: "no-store" })).json();
    const f = [].concat(j?.icestats?.source || []).find((x) => String(x.listenurl || "").endsWith(CFG.montaje));
    return { encendido: true, fuente: Boolean(f), oyentes: f?.listeners ?? null };
  } catch { return { encendido: false, fuente: false, oyentes: null }; }
}
export async function encender() {
  const s = await servidor();
  if (s.encendido) return { yaEstaba: true };
  const r = await hub("POST", "/private/server/start");
  if (r.codigo < 200 || r.codigo >= 300) throw new Error(`Caster no encendió el servidor (HTTP ${r.codigo})`);
  for (let i = 0; i < 40; i++) { if ((await servidor()).encendido) return { yaEstaba: false }; await esperar(3000); }
  throw new Error("El servidor de Caster no respondió a tiempo");
}
export async function apagar() {
  const s = await servidor();
  if (s.fuente) throw new Error("El servidor está recibiendo audio: no se apaga una emisión en curso");
  const r = await hub("POST", "/private/server/stop");
  return r.codigo;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const que = process.argv[2] || "estado";
  if (que === "estado") console.log(JSON.stringify(await servidor()));
  else if (que === "encender") console.log(JSON.stringify(await encender()));
  else if (que === "apagar") console.log("HTTP", await apagar());
  else console.log("Uso: node radio/caster-servidor.mjs estado | encender | apagar");
}
