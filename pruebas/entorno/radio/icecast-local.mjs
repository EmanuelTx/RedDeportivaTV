// Icecast REAL (2.5, instalado en C:\Program Files\Icecast) para pruebas en esta PC.
//   node radio/icecast-local.mjs            → escucha SOLO en 127.0.0.1:8000
//   node radio/icecast-local.mjs --red      → además en la IP de la red de la casa (prueba en iPhone)
//   node radio/icecast-local.mjs --burst 65536
//   node radio/icecast-local.mjs --red --puerto 8010   → segunda instancia (carpeta propia icecast-8010)
// No toca el icecast.xml de la instalación: escribe su propia configuración en
// %LOCALAPPDATA%\RedDeportivaTV-dev\icecast\ y guarda contraseñas aleatorias en la carpeta privada
// (fuera del repositorio). Nunca se publica en Internet: el router no reenvía el puerto 8000.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CARPETA_PRIVADA } from "../proyecto.mjs";

export const PUERTO_ICECAST = 8000;
const INSTALACION = "C:\\Program Files\\Icecast";
const BASE_DIR = path.join(process.env.LOCALAPPDATA || ".", "RedDeportivaTV-dev", "icecast");
const dirDe = (puerto) => (puerto === PUERTO_ICECAST ? BASE_DIR : BASE_DIR + "-" + puerto);
const SECRETOS = path.join(CARPETA_PRIVADA, "icecast-local.json");

/** Contraseñas locales (se crean una vez; solo sirven en esta PC). */
export function clavesIcecast() {
  fs.mkdirSync(CARPETA_PRIVADA, { recursive: true });
  if (!fs.existsSync(SECRETOS)) {
    const c = () => crypto.randomBytes(18).toString("base64url");
    fs.writeFileSync(SECRETOS, JSON.stringify({ fuente: c(), admin: c(), relay: c() }, null, 1));
  }
  return JSON.parse(fs.readFileSync(SECRETOS, "utf8"));
}

export function ipRed() {
  for (const l of Object.values(os.networkInterfaces()).flat()) if (l && l.family === "IPv4" && !l.internal && !l.address.startsWith("169.254")) return l.address;
  return null;
}

function configuracion({ red, burst, clientes, puerto }) {
  const DIR = dirDe(puerto);
  const k = clavesIcecast();
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const sockets = [`<listen-socket><port>${puerto}</port><bind-address>127.0.0.1</bind-address></listen-socket>`];
  if (red) { const ip = ipRed(); if (ip) sockets.push(`<listen-socket><port>${puerto}</port><bind-address>${ip}</bind-address></listen-socket>`); }
  return `<icecast>
  <location>PC de pruebas RDTV</location>
  <admin>pruebas@localhost</admin>
  <hostname>${red ? ipRed() : "127.0.0.1"}</hostname>
  <limits>
    <clients>${clientes}</clients>
    <sources>2</sources>
    <queue-size>524288</queue-size>
    <client-timeout>30</client-timeout>
    <header-timeout>15</header-timeout>
    <source-timeout>10</source-timeout>
    <burst-on-connect>1</burst-on-connect>
    <burst-size>${burst}</burst-size>
  </limits>
  <authentication>
    <source-password>${esc(k.fuente)}</source-password>
    <relay-password>${esc(k.relay)}</relay-password>
    <admin-user>admin</admin-user>
    <admin-password>${esc(k.admin)}</admin-password>
  </authentication>
  ${sockets.join("\n  ")}
  <mount type="normal">
    <mount-name>/vivo</mount-name>
    <max-listeners>${clientes}</max-listeners>
    <public>0</public>
    <stream-name>RedDeportiva Radio (prueba local)</stream-name>
  </mount>
  <fileserve>1</fileserve>
  <paths>
    <logdir>${esc(path.join(DIR, "log"))}</logdir>
    <webroot>${esc(path.join(DIR, "web"))}</webroot>
    <adminroot>${esc(path.join(INSTALACION, "admin"))}</adminroot>
  </paths>
  <logging>
    <accesslog>access.log</accesslog>
    <errorlog>error.log</errorlog>
    <loglevel>information</loglevel>
    <logsize>10000</logsize>
  </logging>
</icecast>
`;
}

function responde(puerto = PUERTO_ICECAST) {
  return new Promise((r) => {
    const q = http.get(`http://127.0.0.1:${puerto}/status-json.xsl`, { timeout: 1500 }, (res) => { res.resume(); r(res.statusCode === 200); });
    q.on("error", () => r(false)); q.on("timeout", () => { q.destroy(); r(false); });
  });
}

/** Arranca Icecast y espera a que responda. Devuelve { proceso, clave, detener() }. */
export async function arrancarIcecast({ red = false, burst = 32768, clientes = 200, puerto = PUERTO_ICECAST } = {}) {
  const DIR = dirDe(puerto);
  const exe = path.join(INSTALACION, "bin", "icecast.exe");
  if (!fs.existsSync(exe)) throw new Error("Icecast no está instalado en " + INSTALACION);
  if (await responde(puerto)) throw new Error(`Ya hay algo escuchando en el puerto ${puerto}`);
  fs.mkdirSync(path.join(DIR, "log"), { recursive: true });
  // Copia propia del webroot + una página en blanco: las pruebas de latencia analizan el audio desde
  // el MISMO origen que Icecast (Icecast no manda cabeceras CORS).
  const web = path.join(DIR, "web");
  if (!fs.existsSync(web)) fs.cpSync(path.join(INSTALACION, "web"), web, { recursive: true });
  fs.writeFileSync(path.join(web, "prueba-rdtv.html"), "<!doctype html><meta charset=utf-8><title>prueba</title>");
  const archivo = path.join(DIR, "icecast.xml");
  fs.writeFileSync(archivo, configuracion({ red, burst, clientes, puerto }));
  const proceso = spawn(exe, ["-c", archivo], { cwd: INSTALACION, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let salida = "";
  proceso.stdout.on("data", (d) => { salida += d; });
  proceso.stderr.on("data", (d) => { salida += d; });
  for (let i = 0; i < 60; i++) {
    if (await responde(puerto)) return { proceso, clave: clavesIcecast().fuente, detener: () => proceso.kill() };
    if (proceso.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  proceso.kill();
  throw new Error("Icecast no arrancó: " + salida.slice(-400));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const red = process.argv.includes("--red");
  const i = process.argv.indexOf("--burst");
  const ip = process.argv.indexOf("--puerto");
  const puerto = ip > 0 ? Number(process.argv[ip + 1]) : PUERTO_ICECAST;
  const ic = await arrancarIcecast({ red, puerto, burst: i > 0 ? Number(process.argv[i + 1]) : 32768 });
  console.log(`Icecast REAL en http://127.0.0.1:${puerto}/vivo (estado: /status-json.xsl)`);
  if (red) console.log(`  En la red de la casa: http://${ipRed()}:${puerto}/vivo`);
  console.log(`  Emitir: icecast://source:<clave en la carpeta privada>@127.0.0.1:${puerto}/vivo  · Ctrl+C para cerrar`);
  const fin = () => { ic.detener(); process.exit(0); };
  process.on("SIGINT", fin); process.on("SIGTERM", fin);
  ic.proceso.on("exit", (c) => { console.log("Icecast terminó", c); process.exit(c || 0); });
}
