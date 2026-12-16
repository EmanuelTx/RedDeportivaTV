// SOLO PRUEBAS · Túnel HTTPS temporal con vigilancia y reconexión automática hacia la puerta pública limitada
// (radio/servidor-publico-pruebas.mjs, 127.0.0.1:8146). Nunca expone el panel ni la API de control.
//   node radio/tunel-pruebas.mjs
// · Proveedores gratuitos sin cuenta, en orden: serveo.net (SSH) → túnel rápido de Cloudflare → localhost.run (SSH).
// · Cada 30 s comprueba DESDE INTERNET (pidiendo la dirección pública) que /api/en-vivo responda; tras 2 fallas
//   seguidas, o si el proceso se cae, reconecta (y si un proveedor falla 3 veces seguidas, pasa al siguiente).
// · La dirección vigente queda en %LOCALAPPDATA%/RedDeportivaTV-dev/radio-pruebas/tunel-actual.txt y el QR en
//   docs/capturas-radio-caster/qr-prueba.png (se regenera solo si la dirección cambia).
// · Usa una clave SSH propia de prueba (carpeta privada) para que serveo mantenga la misma dirección al reconectar.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "..", "..", "..");
const DEV = path.join(process.env.LOCALAPPDATA, "RedDeportivaTV-dev");
const CLAVE = path.join(DEV, "privado", "tunel_pruebas_ed25519");
const ACTUAL = path.join(DEV, "radio-pruebas", "tunel-actual.txt");
const QR = path.join(RAIZ, "docs", "capturas-radio-caster", "qr-prueba.png");
const CLOUDFLARED = "C:/Users/toggl/RedDeportivaTV/herramientas/cloudflared/cloudflared.exe";
const LOCAL = "http://127.0.0.1:8146";
const req = createRequire(path.join(AQUI, "..", "package.json"));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toLocaleTimeString("es-PY"), ...a);
fs.mkdirSync(path.dirname(CLAVE), { recursive: true });
fs.mkdirSync(path.dirname(ACTUAL), { recursive: true });
fs.mkdirSync(path.dirname(QR), { recursive: true });
if (!fs.existsSync(CLAVE)) execFileSync("ssh-keygen", ["-t", "ed25519", "-N", "", "-C", "rdtv-tunel-pruebas", "-f", CLAVE], { stdio: "ignore" });

const SSH = ["-i", CLAVE, "-o", "IdentitiesOnly=yes", "-o", "StrictHostKeyChecking=accept-new", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3", "-o", "ExitOnForwardFailure=yes"];
const PROVEEDORES = [
  { nombre: "serveo", cmd: "ssh", args: [...SSH, "-R", "80:127.0.0.1:8146", "serveo.net"], re: /https:\/\/[a-z0-9.-]+\.serveo(?:usercontent)?\.[a-z]+/i },
  { nombre: "cloudflare", cmd: CLOUDFLARED, args: ["tunnel", "--no-autoupdate", "--url", LOCAL], re: /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i },
  { nombre: "localhost.run", cmd: "ssh", args: [...SSH, "-R", "80:127.0.0.1:8146", "nokey@localhost.run"], re: /https:\/\/[a-z0-9]+\.(?:app\.)?lhr\.life/i },
];

async function responde(url) {
  try { const r = await fetch(url + "/api/en-vivo", { signal: AbortSignal.timeout(15000), cache: "no-store" }); return r.ok && (await r.json()).hasOwnProperty("radio"); } catch { return false; }
}
async function hacerQR(url) {
  const { chromium } = req("playwright-core");
  const nav = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const p = await nav.newPage({ viewport: { width: 520, height: 470 } });
    await p.setContent(`<html><body style="margin:0;background:#fff;font:600 18px system-ui;text-align:center"><div id="q" style="padding:24px 0 8px"></div><div style="padding:0 16px 16px;word-break:break-all">RedDeportiva Radio · PRUEBA<br><span style="font-weight:400;font-size:14px">${url}</span></div></body></html>`);
    await p.addScriptTag({ url: "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js" });
    await p.evaluate((u) => { const q = qrcode(0, "M"); q.addData(u); q.make(); document.getElementById("q").innerHTML = q.createSvgTag({ cellSize: 8, margin: 4 }); }, url);
    await p.screenshot({ path: QR, fullPage: true });
  } finally { await nav.close(); }
}

let indice = 0, fallasProveedor = 0, ultimaUrl = fs.existsSync(ACTUAL) ? fs.readFileSync(ACTUAL, "utf8").trim() : "";
for (;;) {
  const pr = PROVEEDORES[indice];
  log(`Abriendo túnel (${pr.nombre})…`);
  const h = spawn(pr.cmd, pr.args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let url = null, vivo = true;
  const leer = (d) => { const m = pr.re.exec(String(d).replace(/\x1b\[[0-9;]*m/g, "")); if (m && !url) url = m[0]; };
  h.stdout.on("data", leer); h.stderr.on("data", leer);
  h.on("exit", () => { vivo = false; });
  for (let i = 0; i < 60 && !url && vivo; i++) await esperar(500);
  let ok = false;
  if (url) for (let i = 0; i < 8 && vivo && !(ok = await responde(url)); i++) await esperar(5000);
  if (!ok) {
    log(`${pr.nombre}: no quedó accesible desde Internet${url ? " (" + url + ")" : ""}`);
    try { h.kill(); } catch { /* nada */ }
    if (++fallasProveedor >= 3 || !url) { indice = (indice + 1) % PROVEEDORES.length; fallasProveedor = 0; }
    await esperar(3000);
    continue;
  }
  fallasProveedor = 0;
  const pagina = url + "/radio/";
  fs.writeFileSync(ACTUAL, pagina);
  if (pagina !== ultimaUrl) { ultimaUrl = pagina; await hacerQR(pagina).catch((e) => log("QR no generado:", e.message)); log(`DIRECCIÓN NUEVA → ${pagina} (QR actualizado)`); }
  else log(`Túnel activo, misma dirección → ${pagina}`);
  let seguidas = 0;
  while (vivo) {
    await esperar(30000);
    if (!vivo) break;
    if (await responde(url)) seguidas = 0;
    else if (++seguidas >= 2) { log("El túnel dejó de responder desde Internet: reconectando…"); break; }
  }
  try { h.kill(); } catch { /* nada */ }
  if (!vivo) log("El proceso del túnel se cerró: reconectando…");
  await esperar(2000);
}
