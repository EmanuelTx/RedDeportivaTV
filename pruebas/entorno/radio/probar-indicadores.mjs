// Indicadores de emisión sincronizados y SIN recargar (rama radio-en-vivo, sin publicar).
// Requiere: node servidor-local.mjs (puerto 8140).   Uso: node radio/probar-indicadores.mjs
// · /radio/: el texto de arriba («Ahora no estamos al aire…»), la ayuda y el título de la pestaña cambian solos
//   cuando la emisión empieza y cuando termina.
// · Portada: la barra «No estamos al aire» y el módulo «Al aire» cambian solos; el reproductor abierto y la portada
//   muestran lo mismo.
// · La ayuda de la pantalla bloqueada dice solo lo comprobado (con Caster: el audio sigue; sin controles, logo ni datos).
// El estado (/api/en-vivo) se SIMULA en el navegador: no toca la base ni producción. Sin Internet ni YouTube.
import { abrir, BASE } from "../navegador.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let bien = 0, mal = 0;
const fallas = [];
const ok = (c, t, d = "") => { if (c) bien++; else { mal++; fallas.push(t); } console.log(`  ${c ? "✔" : "✘"} ${t}${d ? " · " + d : ""}`); };

const URL_CASTER = "https://www.caster.fm/reproductor/tokenDeDemostracion1/canal-demo";
const URL_PROPIA = "http://127.0.0.1:9/vivo";   // nunca se descarga: nadie toca ▶ en esta prueba
const ahora = () => new Date().toISOString();
const aire = (audio_url) => ({
  habilitada: true, al_aire: true, servidor: "ok", audio_url, calidad_kbps: 96, inicio: new Date(Date.now() - 1800000).toISOString(), oyentes: 14,
  titulo: null, campeonato: "Torneo Integración de la Plaza", categoria: "Primera", jornada: "Fecha 7",
  local: "Libre Sport Caaguazú", visitante: "San Luis", escudo_local: null, escudo_visitante: null,
  marcador: [2, 1], cambio: null, retraso: 0, periodo: "2T", reloj: { segundos: 1200, desde: new Date(Date.now() - 65000).toISOString() },
  video_url: null, patrocinadores: [], actualizado_en: ahora()
});
const APAGADA = () => ({ habilitada: false, al_aire: false, motivo: "desactivada", actualizado_en: ahora() });
const FUERA_CASTER = () => ({ habilitada: true, al_aire: false, servidor: "ok", audio_url: URL_CASTER, motivo: "sin_fuente", actualizado_en: ahora() });

const T = {
  aire: "Escuchá el relato del partido",
  fuera: "Ahora no estamos al aire",
  bloqueoPropio: "lo controlás desde la pantalla de bloqueo",
  bloqueoExterno: "la pantalla bloqueada no muestra controles",
  corteExterno: "tocá PLAY en el reproductor",
  corteNeutro: "vas a ver cuándo vuelve la transmisión",
  corteDiscurso: "se reconecta solo"
};
const EMBED = `(function(){ function revisar(){ document.querySelectorAll('.cstrEmbed[data-rendered="false"]').forEach(function(d){ d.setAttribute('data-rendered','true'); d.innerHTML='<div style="height:120px;background:#222"></div>'; window.dispatchEvent(new Event('playerIframeLoaded')); }); } window.casterfmWidgetsRescan = revisar; revisar(); })();`;

async function caso(movil) {
  const et = movil ? "celular" : "computadora";
  console.log(`\n${et}`);
  const { contexto, cerrar } = await abrir({ movil });
  let radio = APAGADA();
  let consultas = 0;
  await contexto.route("**/api/en-vivo", (r) => { consultas++; r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ en_vivo: [], radio, ahora: ahora() }) }); });
  await contexto.route("https://cdn.cloud.caster.fm/**", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: EMBED }));
  await contexto.route(/caster\.fm|ytimg\.com|youtube\.com/, (r) => r.abort());
  const p = await contexto.newPage();
  const leer = () => p.evaluate(() => ({
    intro: document.querySelector("[data-radio-intro]")?.textContent || "",
    ayuda: [...document.querySelectorAll("[data-ayuda-item]")].map((l) => l.textContent).join(" | "),
    titulo: document.title,
    placa: document.querySelector('[data-rr="placa"]')?.textContent || "",
    marca: window.__sinRecargar === 1
  }));
  const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return { ms: Date.now() - t0, v }; await esperar(400); } return null; };
  const alVolver = () => p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  // ---------- /radio/ ----------
  // La página llega con el estado REAL de la base de PRUEBAS (apagada); después manda la simulación.
  await p.goto(BASE + "/radio/", { waitUntil: "networkidle" });
  await p.evaluate(() => { window.__sinRecargar = 1; });
  await esperar(800);
  let e = await leer();
  ok(e.intro.startsWith(T.fuera), "/radio/ sin emisión: «Ahora no estamos al aire…»");
  ok(e.titulo.startsWith("RedDeportiva Radio"), "Título de la pestaña sin emisión", e.titulo);
  ok(!e.ayuda.includes(T.bloqueoPropio) && !e.ayuda.includes(T.corteDiscurso), "Sin saber el reproductor, la ayuda no promete controles en la pantalla bloqueada ni reconexión sola", e.ayuda.slice(0, 120));

  radio = aire(URL_PROPIA);
  if (!movil) {
    const r = await hasta(async () => (await leer()).intro.startsWith(T.aire), 40000);
    ok(r !== null, "Empieza la emisión: el texto de arriba cambia SOLO, sin recargar ni tocar nada", r ? `${(r.ms / 1000).toFixed(1)} s (consulta cada 30 s)` : "no cambió en 40 s");
  } else {
    await alVolver();
    const r = await hasta(async () => (await leer()).intro.startsWith(T.aire), 5000);
    ok(r !== null, "Al volver a la pestaña con la emisión empezada, el texto cambia enseguida", r ? `${(r.ms / 1000).toFixed(1)} s` : "");
  }
  e = await leer();
  ok(e.marca, "Sin recargar la página");
  ok(e.titulo.startsWith("Escuchá en vivo: Libre Sport Caaguazú vs San Luis"), "El título de la pestaña pasa a «Escuchá en vivo: …»", e.titulo);
  ok(e.placa === "En vivo", "El reproductor de la página dice «En vivo»");
  ok(e.ayuda.includes(T.bloqueoPropio) && e.ayuda.includes(T.corteDiscurso), "Con nuestro reproductor: la ayuda de siempre (comprobada en iPhone)");
  await p.screenshot({ path: path.join(RAIZ, "docs", "demo-radio-web", `${et}-radio-cambia-sola.png`) }).catch(() => {});

  radio = aire(URL_CASTER);
  await alVolver();
  const rc = await hasta(async () => (await leer()).ayuda.includes(T.bloqueoExterno), 5000);
  e = await leer();
  ok(rc !== null && e.ayuda.includes(T.corteExterno) && !e.ayuda.includes(T.corteDiscurso), "Con Caster: «el audio sigue sonando… la pantalla bloqueada no muestra controles» y avisa cuándo volver a tocar PLAY", e.ayuda.slice(0, 140));

  radio = FUERA_CASTER();
  await alVolver();
  const rf = await hasta(async () => (await leer()).intro.startsWith(T.fuera), 5000);
  e = await leer();
  ok(rf !== null && e.titulo.startsWith("RedDeportiva Radio") && e.placa === "Fuera del aire", "Termina la emisión: texto, título y reproductor vuelven a «fuera del aire» solos", `${e.placa}`);
  ok(e.marca, "Todo sin recargar la página");

  // ---------- Portada ----------
  radio = APAGADA();
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.evaluate(() => { window.__sinRecargar = 1; });
  await esperar(1000);
  const barra = () => p.evaluate(() => ({
    fuera: /No estamos al aire/.test(document.getElementById("aire")?.textContent || ""),
    escuchar: Boolean(document.querySelector("#aire [data-radio-escuchar]")),
    marca: window.__sinRecargar === 1
  }));
  let b = await barra();
  ok(b.fuera && !b.escuchar, "Portada sin emisión: barra «No estamos al aire»");
  radio = aire(URL_CASTER);
  if (!movil) {
    const r = await hasta(async () => (await barra()).escuchar, 40000);
    ok(r !== null, "Portada: al empezar la emisión aparece «Escuchar» solo, sin recargar", r ? `${(r.ms / 1000).toFixed(1)} s (consulta cada 30 s)` : "no cambió en 40 s");
  } else {
    await esperar(11000);   // la portada no vuelve a consultar si lo hizo hace menos de 10 s (al volver enseguida no hace falta)
    await alVolver();
    ok((await hasta(async () => (await barra()).escuchar, 5000)) !== null, "Portada: al volver a la pestaña aparece «Escuchar» enseguida");
  }
  // Reproductor abierto y portada: mismo estado
  await p.locator("#aire [data-radio-escuchar]").first().click();
  await esperar(1500);
  radio = FUERA_CASTER();
  await alVolver();
  const sinc = await hasta(async () => {
    const x = await p.evaluate(() => ({ barra: /No estamos al aire/.test(document.getElementById("aire")?.textContent || ""), rep: window.RDTVRadio?.estado()?.datos?.al_aire }));
    return x.barra && x.rep === false ? x : null;
  }, 6000);
  ok(sinc !== null, "Termina la emisión con el reproductor abierto: la portada y el reproductor dicen lo mismo");
  b = await barra();
  ok(b.marca, "Portada sin recargar");
  await cerrar();
  return consultas;
}

try {
  const c1 = await caso(false);
  const c2 = await caso(true);
  ok(c1 < 20 && c2 < 20, "Consultas al servidor moderadas", `${c1} y ${c2} consultas en toda la prueba`);
} catch (e) { mal++; fallas.push("Excepción: " + e.message); console.error(e); }
fs.mkdirSync(path.join(RAIZ, "pruebas", "resultados"), { recursive: true });
fs.writeFileSync(path.join(RAIZ, "pruebas", "resultados", "radio-indicadores.json"), JSON.stringify({ fecha: new Date().toISOString(), bien, mal, fallas }, null, 2));
console.log(`\n${bien}/${bien + mal} correctas${mal ? " · FALLAS: " + fallas.join(" | ") : ""}`);
process.exit(mal ? 1 : 0);
