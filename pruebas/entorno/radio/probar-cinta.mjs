// Indicador «RADIO EN VIVO» fuera de la portada: cinta bajo el encabezado y «EN VIVO» en el menú.
// Requiere node servidor-local.mjs (8140). Estado simulado con /api/en-vivo (la consulta directa se bloquea).
//   node radio/probar-cinta.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir, BASE } from "../navegador.mjs";

const SALIDA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../docs/demo-radio-web");
fs.mkdirSync(SALIDA, { recursive: true });
let bien = 0, mal = 0;
const ok = (c, t, d = "") => { c ? bien++ : mal++; console.log(`  ${c ? "✔" : "✘"} ${t}${d ? " · " + d : ""}`); };
const AIRE = { habilitada: true, al_aire: true, servidor: "ok", audio_url: "https://radio.ejemplo.test/vivo", local: "Libre Sport Caaguazú", visitante: "San Luis",
  campeonato: "Torneo Integración de la Plaza", marcador: [2, 1], periodo: "2T", retraso: 0, patrocinadores: [] };

for (const movil of [false, true]) {
  const et = movil ? "celular" : "computadora";
  console.log(`\n${et}`);
  const { contexto, cerrar } = await abrir({ movil });
  let radio = AIRE;
  await contexto.route("**/api/en-vivo", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ en_vivo: [], radio, ahora: new Date().toISOString() }) }));
  const p = await contexto.newPage();
  const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.goto(BASE + "/noticias/", { waitUntil: "load" });
  const cinta = p.locator("[data-rr-cinta]");
  await cinta.waitFor({ timeout: 15000 }).catch(() => {});
  ok(await cinta.isVisible(), "Al aire: cinta «RADIO EN VIVO» bajo el encabezado en otra sección");
  ok(/Libre Sport Caaguazú vs San Luis/.test(await cinta.innerText().catch(() => "")), "La cinta muestra el partido");
  const desborda = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  ok(!desborda, "Sin desbordes horizontales");
  ok(await p.locator('a.es-en-vivo[href="/radio/"]').count() > 0, "El menú marca «EN VIVO» en Radio en vivo");
  await p.screenshot({ path: path.join(SALIDA, `${et}-cinta-en-vivo.png`) });
  await cinta.click();
  await p.waitForURL(/\/radio\/$/, { timeout: 15000 }).catch(() => {});
  ok(/\/radio\/$/.test(p.url()), "Tocar la cinta lleva a la radio");
  ok(await p.locator("[data-rr-cinta]").count() === 0, "En /radio/ la cinta no se repite");
  // Fuera del aire: nada
  radio = { habilitada: false, al_aire: false };
  const p2 = await contexto.newPage();
  await p2.goto(BASE + "/noticias/", { waitUntil: "load" });
  await p2.waitForTimeout(3000);
  ok(await p2.locator("[data-rr-cinta]").count() === 0, "Fuera del aire: sin cinta");
  ok(await p2.locator("a.es-en-vivo").count() === 0, "Fuera del aire: el menú no dice EN VIVO");
  ok(errores.length === 0, "Sin errores en la página", errores.join(" | "));
  await cerrar();
}
console.log(`\n${bien}/${bien + mal} correctas`);
process.exit(mal ? 1 : 0);
