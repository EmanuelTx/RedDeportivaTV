// Pruebas SIMULADAS del modo «reproductor externo» (Caster.fm gratuito) de RedDeportiva Radio.
// Requiere: node servidor-local.mjs (puerto 8140). No usa Internet: el código de Caster (embed.js) y su
// reproductor se reemplazan por imitaciones locales que respetan su regla (3 enlaces obligatorios).
//   node radio/probar-caster.mjs
// Estas pruebas NO demuestran que el reproductor real de Caster suene, ni el comportamiento con el
// teléfono bloqueado: eso se verifica con la cuenta real y teléfonos reales (docs/RADIO_CASTER_FM.md).
import { abrir, BASE } from "../navegador.mjs";
import fs from "node:fs";

// js/radio.js es código de navegador (no se puede importar en Node): se toma su misma expresión.
const fuente = fs.readFileSync(new URL("../../../js/radio.js", import.meta.url), "utf8");
const CASTER_RE = new Function("return " + /const CASTER_RE = (\/.+\/);/.exec(fuente)[1])();
const proveedorDe = (url) => { const m = typeof url === "string" ? CASTER_RE.exec(url) : null; return m ? { tipo: "caster", token: m[1], canal: m[2] || "" } : null; };

let fallas = 0;
const ok = (cond, texto) => { console.log(`${cond ? "OK   " : "FALLA"} ${texto}`); if (!cond) fallas++; };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* 0. Notación de la dirección (sin navegador) */
const URL_CASTER = "https://www.caster.fm/reproductor/tokenPublicoDePrueba123/canal-1";
ok(proveedorDe(URL_CASTER)?.tipo === "caster" && proveedorDe(URL_CASTER).token === "tokenPublicoDePrueba123" && proveedorDe(URL_CASTER).canal === "canal-1", "notación Caster reconocida (token y canal)");
ok(proveedorDe("https://caster.fm/reproductor/abcd1234")?.canal === "", "notación Caster sin canal");
ok(proveedorDe("https://radio.lareddeportivatv.com/vivo") === null, "dirección de Icecast → nuestro reproductor");
ok(proveedorDe("https://www.caster.fm/reproductor/x\"><script>/") === null, "notación con caracteres raros → rechazada");
// La misma expresión que valida la base de datos (private.url_audio_valida): la notación se puede guardar sin migración
const VALIDA_BD = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{2,5})?(\/[A-Za-z0-9._~/%-]*)?$/;
ok(VALIDA_BD.test(URL_CASTER), "la notación pasa la validación actual de la base de datos (sin cambios en la API)");

const AL_AIRE = {
  habilitada: true, al_aire: true, servidor: "ok", audio_url: URL_CASTER, calidad_kbps: 96, inicio: new Date().toISOString(), oyentes: 3,
  titulo: null, campeonato: "Torneo Integración de la Plaza", categoria: "Libre", jornada: "Fecha 7",
  local: "Libre Sport Caaguazú", visitante: "San Luis", escudo_local: null, escudo_visitante: null,
  marcador: [2, 1], cambio: null, retraso: 0, periodo: "2T", reloj: { segundos: 1200, desde: new Date(Date.now() - 65000).toISOString() },
  video_url: null, patrocinadores: [{ nombre: "Comercial Ejemplo", logo: null, enlace: "https://example.com", exclusivo: true }], actualizado_en: new Date().toISOString()
};
const FIN = { habilitada: false, al_aire: false, motivo: "desactivada" };

// Imitación de embed.js: misma interfaz pública (cstrEmbed, data-rendered, casterfmWidgetsRescan, iframe) y misma regla de enlaces.
const EMBED = `(function(){
  window.__cargasEmbed = (window.__cargasEmbed || 0) + 1;
  function revisar(){ document.querySelectorAll('.cstrEmbed[data-rendered="false"]').forEach(function(d){
    var a = d.querySelectorAll('a'); var textos = ['Shoutcast Hosting','Stream Hosting','Radio Server Hosting'];
    if (a.length !== 3 || ![].every.call(a, function(x, i){ return x.href.indexOf('https://www.caster.fm') === 0 && x.textContent === textos[i]; })) { console.error("'Powered by' links are missing."); return; }
    d.setAttribute('data-rendered','true'); d.innerHTML = '';
    var f = document.createElement('iframe'); f.src = 'https://widgets.cloud.caster.fm/public/widgets/player/?token=' + d.dataset.publictoken + '&theme=' + d.dataset.theme + '&color=' + d.dataset.color;
    f.style.width = '100%'; f.style.height = '120px'; d.appendChild(f); window.dispatchEvent(new Event('playerIframeLoaded'));
  }); }
  window.casterfmWidgetsRescan = revisar; revisar();
})();`;

async function caso(movil) {
  const et = movil ? "celular" : "computadora";
  const { contexto, cerrar } = await abrir({ movil });
  let estadoApi = { en_vivo: [], radio: AL_AIRE };
  let pedidosEmbed = 0, pedidosReproductor = 0, pedidosAudio = 0;
  await contexto.route("**/api/en-vivo", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...estadoApi, ahora: new Date().toISOString() }) }));
  await contexto.route("https://cdn.cloud.caster.fm/**", (r) => { pedidosEmbed++; r.fulfill({ status: 200, contentType: "text/javascript", body: EMBED }); });
  await contexto.route("https://widgets.cloud.caster.fm/**", (r) => { pedidosReproductor++; r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><body style='margin:0;background:#222;color:#fff;font:14px sans-serif'><p>Reproductor simulado de Caster.fm</p>" }); });
  contexto.on("request", (q) => { if (/\/vivo(\?|$)/.test(q.url())) pedidosAudio++; });
  const p = await contexto.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && /Powered by/.test(m.text())) errores.push(m.text()); });
  const marco = () => p.evaluate(() => { const f = document.querySelector('#rdtv-radio [data-rr="externo"] iframe'); return f ? (f.__marca || (f.__marca = Math.random())) : null; });

  /* 1. Portada: nada externo se carga hasta tocar «Escuchar» */
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.waitForSelector("[data-radio-escuchar]", { timeout: 8000 }).catch(() => {});
  ok(await p.locator("[data-radio-escuchar]").count() > 0, `${et}: al aire → botón «Escuchar» en la portada`);
  ok(pedidosEmbed === 0 && pedidosReproductor === 0, `${et}: Caster no se descarga hasta tocar «Escuchar» (privacidad y datos)`);

  /* 2. Tocar «Escuchar» abre nuestro panel con el reproductor de Caster adentro */
  await p.locator("[data-radio-escuchar]").first().click();
  await p.waitForSelector('#rdtv-radio [data-rr="externo"] iframe', { timeout: 8000 }).catch(() => {});
  const m1 = await marco();
  ok(m1 !== null, `${et}: reproductor de Caster montado dentro del panel`);
  ok(await p.locator("#rr-hoja").isVisible(), `${et}: el panel se abre desplegado`);
  ok(await p.locator("#rr-hoja [data-rr='goles']").innerText().then((t) => /2\s*–\s*1/.test(t)), `${et}: nuestro marcador visible junto al reproductor`);
  ok(await p.locator("audio").count() === 0 && pedidosAudio === 0, `${et}: nuestro <audio> no se usa (un solo audio, el del proveedor)`);
  ok(await p.locator("#rr-hoja .rr-play--grande").isHidden(), `${et}: en el panel, el ▶ propio cede el lugar al de Caster`);
  ok(await p.locator('#rdtv-radio .cstrEmbed[data-rendered="true"]').count() === 1, `${et}: los enlaces obligatorios de Caster están (el reproductor cargó)`);
  ok(await p.evaluate(() => document.documentElement.dataset.radioProveedor) === "caster", `${et}: la página sabe que el proveedor es Caster`);

  /* 3. Barra mínima: ▶ despliega/oculta el panel sin recargar el reproductor */
  await p.locator("#rr-hoja [data-rr-accion='contraer']").click();
  ok(await p.locator("#rr-hoja").isHidden(), `${et}: minimizar el panel`);
  ok(await marco() === m1, `${et}: al minimizar, el reproductor sigue (no se recarga)`);
  await p.locator(".rr-mini [data-rr-accion='alternar']").click();
  ok(await p.locator("#rr-hoja").isVisible() && await marco() === m1, `${et}: ▶ de la barra vuelve a mostrar el mismo reproductor`);

  /* 4. Marcador automático: llega un gol */
  estadoApi = { en_vivo: [], radio: { ...AL_AIRE, marcador: [3, 1], actualizado_en: new Date().toISOString() } };
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await esperar(1200);
  ok(await p.locator("#rr-hoja [data-rr='goles']").innerText().then((t) => /3\s*–\s*1/.test(t)), `${et}: el marcador se actualiza solo (3–1)`);
  ok(await p.locator(".rr-mini__titulo").textContent().then((t) => /3–1/.test(t)), `${et}: la barra mínima muestra el marcador nuevo`);

  /* 5. Navegación continua: cambiar de página sin cortar el audio */
  await p.locator("#rr-hoja [data-rr-accion='contraer']").click();
  const destino = await p.evaluate(() => { const a = [...document.querySelectorAll('header a[href^="/"], nav a[href^="/"]')].find((x) => !/^\/(radio|admin)?\/?$/.test(new URL(x.href).pathname) && x.offsetParent); return a ? new URL(a.href).pathname : null; });
  if (destino) {
    await p.evaluate((d) => { const a = document.createElement("a"); a.href = d; a.id = "__ir"; a.textContent = "ir"; document.body.appendChild(a); }, destino);
    await p.locator("#__ir").click();
    await p.waitForURL((u) => u.pathname === destino, { timeout: 8000 }).catch(() => {});
    await esperar(800);
    ok(new URL(p.url()).pathname === destino && await marco() === m1, `${et}: navegar a ${destino} no recarga el reproductor (el audio sigue)`);
  } else ok(false, `${et}: no se encontró un enlace del sitio para probar la navegación`);

  /* 6. /radio/: nuestro diseño completo; el panel flotante (donde suena) sigue visible */
  await p.evaluate(() => { const a = document.createElement("a"); a.href = "/radio/"; a.id = "__ir-radio"; a.textContent = "radio"; document.body.appendChild(a); });
  await p.locator("#__ir-radio").click();
  await p.waitForURL((u) => u.pathname === "/radio/", { timeout: 8000 }).catch(() => {});
  await p.waitForSelector("[data-radio-pagina] [data-rr-full]", { timeout: 8000 }).catch(() => {});
  await esperar(600);
  ok(await marco() === m1, `${et}: en /radio/ sigue el mismo reproductor`);
  ok(await p.locator("#rdtv-radio .rr-mini").isVisible(), `${et}: en /radio/ la barra de la radio queda visible (es donde suena)`);
  ok(await p.locator("[data-radio-pagina] .rr-play--grande").isVisible(), `${et}: en /radio/ se conserva nuestro ▶ grande`);
  ok(await p.locator("[data-radio-pagina] [data-rr='externo']").isHidden(), `${et}: la página no crea un segundo reproductor`);
  await p.locator("[data-radio-pagina] .rr-play--grande").click();
  ok(await p.locator("#rr-hoja").isVisible() && await marco() === m1, `${et}: nuestro ▶ de /radio/ abre el panel con el reproductor`);
  ok(await p.locator('iframe[src*="widgets.cloud.caster.fm"]').count() === 1, `${et}: siempre un solo reproductor de Caster`);

  /* 6b. Corte de la emisión y vuelta: aviso «se restableció» sin tocar el reproductor */
  const TEXTO = "La transmisión se restableció. Si dejaste de escuchar, pulsá PLAY para continuar.";
  const aviso = p.locator('#rr-hoja [data-rr="aviso-vuelta"]');
  const recargas = pedidosReproductor;
  const refrescar = async () => { await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await esperar(1200); };
  ok(await aviso.isHidden(), `${et}: sin corte, no hay aviso`);
  estadoApi = { en_vivo: [], radio: { ...AL_AIRE, al_aire: false, oyentes: 0, inicio: null } };
  await refrescar();
  ok(await aviso.isHidden() && await marco() === m1, `${et}: durante el corte no se muestra el aviso ni se toca el reproductor`);
  estadoApi = { en_vivo: [], radio: { ...AL_AIRE, inicio: new Date().toISOString() } };
  await refrescar();
  ok(await aviso.isVisible() && (await aviso.innerText()).includes(TEXTO), `${et}: al volver la emisión aparece el aviso con el texto pedido`);
  ok(await marco() === m1 && pedidosReproductor === recargas, `${et}: el aviso no recarga ni reemplaza el reproductor de Caster (quien sigue escuchando no se corta)`);
  ok(await p.locator('#rr-hoja [data-rr="aviso-vuelta"]').evaluate((el) => el.getAttribute("role")) === "status", `${et}: el aviso se anuncia a lectores de pantalla sin robar el foco`);
  await p.locator("#rr-hoja [data-rr-accion='contraer']").click();
  const mini = p.locator(".rr-mini__estado");
  ok(await mini.isVisible() && /Volvió · tocá PLAY/.test(await mini.innerText()), `${et}: con el panel minimizado, la barra también avisa`);
  const recortado = await mini.evaluate((el) => { const t = el.lastElementChild; return t.scrollWidth > t.clientWidth + 1; });
  ok(!recortado, `${et}: el aviso de la barra entra entero, sin cortarse con «…»`);
  await p.locator(".rr-mini [data-rr-accion='alternar']").click();
  ok(await aviso.isVisible() && await marco() === m1, `${et}: al desplegar el panel el aviso está junto al mismo reproductor`);
  await aviso.locator("[data-rr-accion='cerrar-aviso']").click();
  ok(await aviso.isHidden() && await marco() === m1, `${et}: la ✕ cierra el aviso y el reproductor sigue`);
  // Corte que el sondeo no llegó a ver: la emisión vuelve con otra hora de inicio
  const inicioPrevio = estadoApi.radio.inicio;
  await refrescar();
  ok(await aviso.isHidden(), `${et}: la misma emisión no repite el aviso`);
  estadoApi = { en_vivo: [], radio: { ...AL_AIRE, inicio: new Date(Date.parse(inicioPrevio) + 60000).toISOString() } };
  await refrescar();
  ok(await aviso.isVisible(), `${et}: un corte corto entre consultas (otra hora de inicio) también muestra el aviso`);
  await p.locator('#rdtv-radio [data-rr="externo"] iframe').click();
  await esperar(400);
  ok(await aviso.isHidden(), `${et}: al tocar el reproductor (para dar PLAY) el aviso se retira solo`);

  /* 7. Fin de la transmisión */
  estadoApi = { en_vivo: [], radio: FIN };
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await esperar(1200);
  ok(await p.locator("#rr-hoja [data-rr='placa']").innerText().then((t) => /Fuera del aire/i.test(t)), `${et}: fin de la emisión → «Fuera del aire»`);

  /* 8. Cerrar la radio quita el reproductor (corta el audio) */
  await p.locator("#rr-hoja [data-rr-accion='contraer']").click();
  await p.locator(".rr-mini [data-rr-accion='cerrar']").click();
  ok(await p.locator('iframe[src*="widgets.cloud.caster.fm"]').count() === 0, `${et}: cerrar la radio quita el reproductor de Caster`);
  ok(pedidosEmbed === 1, `${et}: el código de Caster se descargó una sola vez (${pedidosEmbed})`);
  ok(errores.length === 0, `${et}: sin errores en la página${errores.length ? " — " + errores.join(" | ") : ""}`);
  await cerrar();
}

await caso(false);
await caso(true);
console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodas las pruebas pasaron");
process.exit(fallas ? 1 : 0);
