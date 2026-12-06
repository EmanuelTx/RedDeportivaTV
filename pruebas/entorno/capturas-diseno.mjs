// Capturas de diseño (antes / después) del sitio LOCAL contra la base de PRUEBAS.
//   node capturas-diseno.mjs <etiqueta> [publico|panel|todo] [anchos separados por coma]
// Guarda PNG en %LOCALAPPDATA%\RedDeportivaTV-dev\capturas\<etiqueta>\ y avisa de
// desbordes horizontales (contenido más ancho que la pantalla).
import fs from "node:fs";
import path from "node:path";
import { abrir, iniciarSesionAdmin, BASE } from "./navegador.mjs";
import { CARPETA_PRIVADA } from "./proyecto.mjs";

const [etiqueta = "captura", que = "todo", anchosTxt = "390,1440"] = process.argv.slice(2);
const anchos = anchosTxt.split(",").map(Number);
const dir = path.join(path.dirname(CARPETA_PRIVADA), "capturas", etiqueta);
fs.mkdirSync(dir, { recursive: true });

const PUBLICO = [
  ["portada", "/"],
  ["noticias", "/noticias"],
  ["noticia", "/noticias/sim-gran-jornada-en-area-4"],
  ["coberturas", "/coberturas"],
  ["cobertura", "/coberturas/sim-area-4-libre-union-vs-deportivo-sur-2026-11-17"],
  ["dia", "/dias/area-4-2026-11-17"],
  ["campeonato", "/campeonatos/area-4"],
  ["busqueda", "/coberturas?q=area+4+senior"],
  ["sin-resultados", "/coberturas?q=zzzz"],
  ["no-existe", "/noticias/no-existe"],
];
const PANEL = [
  ["panel-inicio", "#/inicio"], ["panel-publicar", "#/publicar"], ["panel-noticias", "#/noticias"],
  ["panel-coberturas", "#/coberturas"], ["panel-dias", "#/dias"], ["panel-campeonatos", "#/campeonatos"],
  ["panel-categorias", "#/categorias"], ["panel-jornadas", "#/jornadas"], ["panel-partidos", "#/partidos"],
  ["panel-envivo", "#/envivo"], ["panel-cuenta", "#/cuenta"],
];

async function recorrer(p) {
  const alto = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < alto; y += 600) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(80); }
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(500);
}
async function desborde(p) {
  return p.evaluate(() => {
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= w + 1) return null;
    const culpables = [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > w + 1 && getComputedStyle(e).position !== "fixed")
      .slice(0, 3).map((e) => e.tagName.toLowerCase() + "." + [...e.classList].join("."));
    return document.documentElement.scrollWidth + "px: " + culpables.join(", ");
  });
}

for (const ancho of anchos) {
  const movil = ancho < 768;
  if (que !== "panel") {
    const nav = await abrir({ movil });
    const p = await nav.contexto.newPage();
    await p.setViewportSize({ width: ancho, height: movil ? 844 : 900 });
    for (const [nombre, ruta] of PUBLICO) {
      await p.goto(BASE + ruta, { waitUntil: "networkidle" });
      await recorrer(p);
      const d = await desborde(p); if (d) console.log(`DESBORDE ${nombre} @${ancho}: ${d}`);
      await p.screenshot({ path: path.join(dir, `${nombre}-${ancho}.png`), fullPage: true });
    }
    await nav.cerrar();
  }
  if (que !== "publico") {
    const anon = await abrir({ movil });
    const a = await anon.contexto.newPage();
    await a.setViewportSize({ width: ancho, height: movil ? 844 : 900 });
    await a.goto(BASE + "/admin/", { waitUntil: "networkidle" });
    await a.waitForTimeout(800);
    await a.screenshot({ path: path.join(dir, `panel-login-${ancho}.png`), fullPage: true });
    const olvido = a.getByText("¿Olvidaste tu contraseña?");
    if (await olvido.count()) { await olvido.click(); await a.waitForTimeout(400); await a.screenshot({ path: path.join(dir, `panel-recuperar-${ancho}.png`), fullPage: true }); }
    await anon.cerrar();

    const nav = await abrir({ conSesion: true, movil });
    const p = await nav.contexto.newPage();
    await p.setViewportSize({ width: ancho, height: movil ? 844 : 900 });
    await iniciarSesionAdmin(p, nav.contexto);
    for (const [nombre, ruta] of PANEL) {
      await p.goto(BASE + "/admin/" + ruta, { waitUntil: "networkidle" });
      await p.waitForTimeout(900);
      const d = await desborde(p); if (d) console.log(`DESBORDE ${nombre} @${ancho}: ${d}`);
      await p.screenshot({ path: path.join(dir, `${nombre}-${ancho}.png`), fullPage: true });
    }
    await nav.cerrar();
  }
}
console.log("Capturas en " + dir);
