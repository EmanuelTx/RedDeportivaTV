// Revisa que ningún título, botón, menú o marcador se salga de su caja (web y panel, 320–1440 px).
// Uso: node revisar-desbordes.mjs   ·   MOTOR=webkit node revisar-desbordes.mjs
import { abrir, iniciarSesionAdmin, BASE } from "./navegador.mjs";
const M = process.env.MOTOR || "chromium";
const PUB = ["/", "/noticias", "/noticias/sim-gran-jornada-en-area-4", "/coberturas", "/campeonatos/area-4", "/dias/area-4-2026-12-01", "/agenda/?dia=2026-12-12", "/agenda/?dia=2026-12-13"];
const ADM = ["/admin/#/inicio", "/admin/#/agenda/2026-12-12", "/admin/#/publicar", "/admin/#/noticias/nuevo", "/admin/#/coberturas", "/admin/#/envivo", "/admin/#/campeonatos"];
const SEL = "h1,h2,h3,.btn,button,a.lado__item,.inferior a,.acceso strong,.acceso span,.marcador__equipo,.marcador__resultado,.partido-c__goles,.partido-c__equipo,.resultado-c__fila b,.resultado-c__fila span,.cal__titulo,.dia__n,.chip-est,.ag-chip,.ag-d,.menu a,.prox__fecha,.det__fecha,.tarjeta__titulo,.noticia__titulo,.eyebrow,.migas li,.chips a,.lista-camp__texto strong";
let fallas = 0;
for (const [panel, rutas] of [[false, PUB], [true, ADM]]) {
  for (const w of [320, 360, 384, 390, 414, 600, 768, 900, 1024, 1180, 1440]) {
    const n = await abrir({ conSesion: panel, movil: w < 768 }); const p = await n.contexto.newPage();
    await p.setViewportSize({ width: w, height: 800 });
    if (panel) await iniciarSesionAdmin(p, n.contexto);
    for (const r of rutas) {
      await p.goto(BASE + r, { waitUntil: "networkidle" }); await p.waitForTimeout(panel ? 900 : 200);
      await p.evaluate(() => document.fonts.ready);
      const malos = await p.evaluate((SEL) => {
        const out = []; const vw = innerWidth;
        if (document.documentElement.scrollWidth > vw + 1) out.push("PÁGINA más ancha: " + document.documentElement.scrollWidth);
        for (const el of document.querySelectorAll(SEL)) {
          const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).visibility === "hidden") continue;
          if (el.closest("[hidden],dialog:not([open]),.solo-lectores")) continue; let a = el.parentElement, enCarrusel = false; while (a) { const ox = getComputedStyle(a).overflowX; if ((ox === "auto" || ox === "scroll") && a.scrollWidth > a.clientWidth) { enCarrusel = true; break; } a = a.parentElement; } if (enCarrusel) continue;
          const cs = getComputedStyle(el);
          const desborda = el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && cs.display !== "inline";
          const fuera = r.right > vw + 1 && cs.position !== "fixed" && !el.closest(".lado");
          if (desborda || fuera) out.push((desborda ? "texto>caja " : "fuera ") + el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0] + " «" + el.textContent.trim().slice(0, 30) + "» " + el.scrollWidth + "/" + el.clientWidth);
        }
        return [...new Set(out)];
      }, SEL);
      if (malos.length) { fallas += malos.length; console.log(`[${M}] ${w}px ${r}\n   ` + malos.join("\n   ")); }
    }
    await n.cerrar();
  }
}
console.log(fallas ? `${fallas} desbordes` : `[${M}] sin desbordes`);
