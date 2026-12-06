// Captura de UNA pantalla (lo que se ve sin desplazarse) del sitio local, para revisar diseño.
//   node pantalla.mjs <ruta> <ancho> [alto] [y=desplazamiento] [panel] [salida.png]
// Ejemplos: node pantalla.mjs / 390      node pantalla.mjs /admin/#/inicio 390 844 panel
import path from "node:path";
import fs from "node:fs";
import { abrir, iniciarSesionAdmin, BASE } from "./navegador.mjs";
import { CARPETA_PRIVADA } from "./proyecto.mjs";

const a = process.argv.slice(2);
const ruta = a[0] || "/";
const ancho = Number(a[1]) || 390;
const alto = Number(a[2]) || (ancho < 768 ? 844 : 900);
const y = Number((a.find((x) => x.startsWith("y=")) || "y=0").slice(2));
const panel = a.includes("panel");
const salida = a.find((x) => x.endsWith(".png")) || path.join(path.dirname(CARPETA_PRIVADA), "capturas", "pantalla.png");
fs.mkdirSync(path.dirname(salida), { recursive: true });

const nav = await abrir({ conSesion: panel, movil: ancho < 768 });
const p = await nav.contexto.newPage();
await p.setViewportSize({ width: ancho, height: alto });
if (panel) await iniciarSesionAdmin(p, nav.contexto);
await p.goto(BASE + ruta, { waitUntil: "networkidle" });
await p.waitForTimeout(700);
if (y) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(700); }
await p.screenshot({ path: salida });
await nav.cerrar();
console.log(salida);
