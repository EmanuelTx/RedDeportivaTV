// Demostración VISUAL de RedDeportiva Radio integrada en la web (rama radio-en-vivo, sin publicar).
// Requiere: node servidor-local.mjs (puerto 8140).   Uso: node radio/demo-radio-web.mjs
// Saca capturas en computadora y celular, al aire y fuera del aire, y arma docs/demo-radio-web/index.html.
// · El estado de la radio (/api/en-vivo) se SIMULA en el navegador: no toca la base ni la web de producción.
// · El reproductor de Caster.fm se reemplaza por una IMITACIÓN local neutra (no se descarga el real ni se usa
//   ningún token): en la web real, en ese lugar aparece el reproductor oficial de Caster.
// · No usa YouTube ni Internet (las miniaturas externas se bloquean).
import { abrir, BASE } from "../navegador.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const SALIDA = path.join(RAIZ, "docs", "demo-radio-web");
fs.mkdirSync(SALIDA, { recursive: true });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const URL_CASTER = "https://www.caster.fm/reproductor/tokenDeDemostracion1/canal-demo";
const ahora = () => new Date().toISOString();
const AL_AIRE = () => ({
  habilitada: true, al_aire: true, servidor: "ok", audio_url: URL_CASTER, calidad_kbps: 96, inicio: new Date(Date.now() - 1800000).toISOString(), oyentes: 14,
  titulo: null, campeonato: "Torneo Integración de la Plaza", categoria: "Primera", jornada: "Fecha 7",
  local: "Libre Sport Caaguazú", visitante: "San Luis", escudo_local: null, escudo_visitante: null,
  marcador: [2, 1], cambio: null, retraso: 0, periodo: "2T", reloj: { segundos: 1200, desde: new Date(Date.now() - 65000).toISOString() },
  video_url: null, patrocinadores: [], actualizado_en: ahora()
});
const FUERA = () => ({ habilitada: true, al_aire: false, servidor: "ok", audio_url: URL_CASTER, motivo: "sin_fuente", actualizado_en: ahora() });

// Imitación de embed.js con la misma interfaz pública (ver probar-caster.mjs).
const EMBED = `(function(){
  function revisar(){ document.querySelectorAll('.cstrEmbed[data-rendered="false"]').forEach(function(d){
    d.setAttribute('data-rendered','true'); d.innerHTML = '';
    var f = document.createElement('iframe'); f.srcdoc = window.__reproductorDemo; /* mismo origen: la captura del celular lo dibuja completo */
    f.style.width = '100%'; f.style.height = '120px'; f.style.border = '0'; d.appendChild(f); window.dispatchEvent(new Event('playerIframeLoaded'));
  }); }
  window.casterfmWidgetsRescan = revisar; revisar();
})();`;
const REPRODUCTOR = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0;font:13px system-ui,sans-serif;background:#1d1f24;color:#e8e8e8;height:120px;display:flex;align-items:center;gap:14px;padding:0 16px;box-sizing:border-box">
<div style="width:52px;height:52px;border-radius:50%;background:#3a3d45;display:grid;place-items:center;flex:none"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#fff"/></svg></div>
<div style="min-width:0"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Libre Sport Caaguazú 2-1 San Luis | RedDeportiva Radio</div>
<div style="opacity:.65;margin-top:4px">Reproductor oficial de Caster.fm · imitación para esta demostración</div></div></body>`;

// En la demo el EMBED arma el iframe con srcdoc (se pasa el HTML por addInitScript).
const capturas = [];
async function dispositivo(movil) {
  const et = movil ? "celular" : "computadora";
  const { contexto, cerrar } = await abrir({ movil });
  let radio = FUERA();
  await contexto.route("**/api/en-vivo", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ en_vivo: [], radio, ahora: ahora() }) }));
  await contexto.route("https://cdn.cloud.caster.fm/**", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: EMBED }));
  await contexto.route("https://widgets.cloud.caster.fm/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: REPRODUCTOR }));
  await contexto.route(/ytimg\.com|youtube\.com/, (r) => r.abort());
  await contexto.addInitScript((html) => { window.__reproductorDemo = html; }, REPRODUCTOR);
  const p = await contexto.newPage();
  const refrescar = async () => { await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await esperar(1300); };
  const foto = async (clave, titulo, nota, completa = false) => {
    const archivo = `${et}-${clave}.png`;
    await esperar(500);
    await p.screenshot({ path: path.join(SALIDA, archivo), fullPage: completa });
    capturas.push({ et, clave, titulo, nota, archivo });
    console.log("captura", archivo);
  };

  /* Fuera del aire */
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await esperar(1200);
  await foto("1-portada-fuera", "Portada · radio fuera del aire", "Sin transmisión, la portada queda como hoy: no aparece ningún botón de radio. «Radio en vivo» sigue en el menú.");
  await p.goto(BASE + "/radio/", { waitUntil: "networkidle" });
  await esperar(1200);
  await foto("2-radio-fuera", "Página /radio/ · fuera del aire", "La página explica que no hay emisión y conserva nuestro reproductor apagado.", !movil);

  /* Al aire */
  radio = AL_AIRE();
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.waitForSelector("[data-radio-escuchar]", { timeout: 8000 }).catch(() => {});
  await esperar(800);
  await p.locator("[data-radio-escuchar]").first().scrollIntoViewIfNeeded().catch(() => {});
  await foto("3-portada-aire", "Portada · radio al aire", "Aparece el aviso «En vivo» con el partido, el marcador y el botón «Escuchar».");
  await p.locator("[data-radio-escuchar]").first().click();
  await p.waitForSelector('#rdtv-radio [data-rr="externo"] iframe', { timeout: 8000 }).catch(() => {});
  await esperar(1200);
  await foto("4-panel-aire", "Al tocar «Escuchar»", "Se abre nuestro panel con el marcador y, adentro, el reproductor oficial de Caster: el oyente toca PLAY ahí.");
  await p.locator("#rr-hoja [data-rr-accion='contraer']").click().catch(() => {});
  const destino = await p.evaluate(() => { const a = [...document.querySelectorAll('header a[href^="/"], nav a[href^="/"]')].find((x) => !/^\/(radio|admin)?\/?$/.test(new URL(x.href).pathname) && x.offsetParent); return a ? new URL(a.href).pathname : null; });
  if (destino) {
    await p.evaluate((d) => { const a = document.createElement("a"); a.href = d; a.id = "__ir"; a.textContent = "ir"; document.body.appendChild(a); }, destino);
    await p.locator("#__ir").click();
    await p.waitForURL((u) => u.pathname === destino, { timeout: 8000 }).catch(() => {});
    await esperar(1200);
    await foto("5-navegando", `Navegando por el sitio (${destino})`, "La radio sigue sonando en la barra inferior mientras se recorre el sitio.");
  }
  await p.evaluate(() => { const a = document.createElement("a"); a.href = "/radio/"; a.id = "__ir-radio"; a.textContent = "radio"; document.body.appendChild(a); });
  await p.locator("#__ir-radio").click();
  await p.waitForURL((u) => u.pathname === "/radio/", { timeout: 8000 }).catch(() => {});
  await esperar(1500);
  await foto("6-radio-aire", "Página /radio/ · al aire", "Diseño completo con marcador, reloj y período. El reproductor que suena es el de la barra flotante.", !movil);

  /* Corte y vuelta de la emisión */
  radio = { ...AL_AIRE(), al_aire: false, inicio: null };
  await refrescar();
  radio = { ...AL_AIRE(), inicio: ahora() };
  await refrescar();
  await p.locator(".rr-mini [data-rr-accion='alternar']").click().catch(() => {});
  await esperar(900);
  await foto("7-aviso-vuelta", "Volvió la emisión después de un corte", "Aviso para quien se quedó sin audio. A quien sigue escuchando no se le toca el reproductor.");
  await p.locator("#rr-hoja [data-rr-accion='contraer']").click().catch(() => {});
  await esperar(700);
  await foto("8-aviso-barra", "El mismo aviso con el panel minimizado", "La barra inferior también lo indica, en rojo.");
  await cerrar();
}

await dispositivo(false);
await dispositivo(true);

const tarjetas = (et) => capturas.filter((c) => c.et === et).map((c) => `<figure><a href="${c.archivo}" target="_blank"><img src="${c.archivo}" alt="${c.titulo}" loading="lazy"></a><figcaption><b>${c.titulo}</b><span>${c.nota}</span></figcaption></figure>`).join("\n");
fs.writeFileSync(path.join(SALIDA, "index.html"), `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RedDeportiva Radio en la web · demostración</title>
<style>
  body { margin: 0; font: 16px/1.5 "Segoe UI", system-ui, sans-serif; color: #111317; background: #f4f5f6; }
  main { max-width: 1240px; margin: 0 auto; padding: 28px 20px 60px; }
  header { border-left: 6px solid #d80f16; padding-left: 14px; margin-bottom: 18px; }
  h1 { margin: 0 0 4px; font-size: 26px; } h2 { margin: 30px 0 12px; font-size: 20px; }
  header p, .aviso { color: #5b6068; margin: 0; }
  .aviso { background: #fff; border: 1px solid #e3e5e8; border-radius: 8px; padding: 12px 16px; margin: 0 0 8px; }
  .grilla { display: grid; gap: 18px; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); }
  .grilla.celular { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
  figure { margin: 0; background: #fff; border: 1px solid #e3e5e8; border-radius: 8px; overflow: hidden; }
  figure img { display: block; width: 100%; height: 300px; object-fit: cover; object-position: top; border-bottom: 1px solid #e3e5e8; }
  .celular figure img { height: 440px; }
  figcaption { padding: 10px 12px 12px; font-size: 14px; } figcaption b { display: block; margin-bottom: 2px; } figcaption span { color: #5b6068; }
</style></head><body><main>
<header><h1>RedDeportiva Radio integrada en la web</h1><p>Demostración para revisar. No está publicada: la web de producción no cambió.</p></header>
<p class="aviso">Capturas de la rama de pruebas con el estado de la radio simulado (${new Date().toLocaleString("es-PY")}). El recuadro oscuro dentro del panel es una <b>imitación</b> del reproductor de Caster.fm: en la web real ahí aparece el reproductor oficial, con su propio diseño y sus enlaces obligatorios. Tocá una captura para verla en tamaño completo.</p>
<p class="aviso">En las capturas de <b>/radio/</b> al aire, el texto de arriba («Ahora no estamos al aire…») es de la demostración: esa frase la arma el servidor con el estado real de la base de pruebas, que está apagada. Con una emisión real dice que estamos al aire. Si alguien ya tenía la página abierta cuando empieza la emisión, esa frase no se actualiza hasta recargar: queda anotado para revisar.</p>
<h2>Computadora (1366 × 800)</h2><div class="grilla">${tarjetas("computadora")}</div>
<h2>Celular (390 × 844)</h2><div class="grilla celular">${tarjetas("celular")}</div>
</main></body></html>`);
console.log(`\n${capturas.length} capturas → ${path.join(SALIDA, "index.html")}`);
