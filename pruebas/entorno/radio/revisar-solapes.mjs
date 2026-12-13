// Con el minirreproductor abierto, ¿tapa algún botón o enlace? Celulares chicos (320, 360, 390) y computadora.
//   node radio/revisar-solapes.mjs     (requiere servidor-local y el simulador con --generador en 8150)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { BASE, protegerContexto } from "../navegador.mjs";

const CAPTURAS = path.join(process.env.LOCALAPPDATA || ".", "RedDeportivaTV-dev", "capturas", "radio");
fs.mkdirSync(CAPTURAS, { recursive: true });
const RADIO = { habilitada: true, al_aire: true, servidor: "ok", audio_url: "http://127.0.0.1:8150/vivo", calidad_kbps: 96, oyentes: 3,
  campeonato: "Torneo Integración de la Plaza", categoria: "Libre", jornada: "Fecha 7", local: "Libre Sport Caaguazú", visitante: "Deportivo San Luis de la Frontera",
  marcador: [2, 1], periodo: "2T", reloj: { segundos: 1200, desde: new Date().toISOString() }, video_url: null, patrocinadores: [] };
const PAGINAS = ["/", "/noticias", "/coberturas", "/agenda/", "/buscar?q=libre", "/radio/"];
const TAMANOS = [[320, 568, true], [360, 740, true], [390, 844, true], [1366, 800, false]];
let fallas = 0;
const navegador = await chromium.launch({ channel: "msedge" });
for (const [w, h, movil] of TAMANOS) {
  const ctx = await navegador.newContext({ viewport: { width: w, height: h }, isMobile: movil, hasTouch: movil, deviceScaleFactor: movil ? 2 : 1 });
  await protegerContexto(ctx);
  await ctx.route("**/api/en-vivo", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ en_vivo: [], radio: RADIO, ahora: new Date().toISOString() }) }));
  const p = await ctx.newPage();
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.locator("#aire .aire__opcion--oir").click();
  await p.waitForSelector(".rr-mini", { state: "visible", timeout: 10000 });
  for (const ruta of PAGINAS) {
    await p.evaluate((u) => { const a = document.createElement("a"); a.href = u; document.body.appendChild(a); a.click(); }, ruta);
    await p.waitForFunction((u) => location.pathname + location.search === u && !document.documentElement.classList.contains("radio-navegando"), ruta, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(700);
    const r = await p.evaluate(async () => {
      // offsetParent no sirve: la barra (y el menú inferior) son position: fixed
      const visible = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 1 && b.height > 1 && cs.visibility !== "hidden" && cs.display !== "none" && !e.closest("[hidden]"); };
      const mini = [...document.querySelectorAll(".rr-mini")].find(visible);
      const res = { problemas: [], desborde: document.documentElement.scrollWidth - innerWidth };
      const revisar = () => {
        const m = mini ? mini.getBoundingClientRect() : null;
        if (!m) return;
        for (const e of document.querySelectorAll("a[href], button, input, select, [role=button]")) {
          if (e.closest(".rr-mini, #rdtv-radio, .rr-hoja") || !visible(e)) continue;
          const b = e.getBoundingClientRect();
          if (b.width < 2 || b.height < 2 || b.bottom <= 0 || b.top >= innerHeight) continue;
          const tapa = Math.max(0, Math.min(b.right, m.right) - Math.max(b.left, m.left)) * Math.max(0, Math.min(b.bottom, m.bottom) - Math.max(b.top, m.top));
          // ¿Queda tapado y no se puede despejar con scroll? Se mira el punto central del elemento.
          if (tapa > 0) {
            const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
            const arriba = document.elementFromPoint(cx, cy);
            if (arriba && arriba.closest(".rr-mini")) res.problemas.push((e.innerText || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 40));
          }
        }
      };
      // Hasta el final real (la portada carga más videos al llegar abajo)
      for (let i = 0, alto = -1; i < 8 && alto !== document.documentElement.scrollHeight; i++) {
        alto = document.documentElement.scrollHeight; scrollTo(0, alto); await new Promise((r) => setTimeout(r, 700));
      }
      // La agenda (y otras) pueden mover el scroll mientras cargan: se confirma que de verdad se está al final.
      for (let i = 0; i < 6 && scrollY + innerHeight < document.documentElement.scrollHeight - 2; i++) {
        scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 500));
      }
      res.alFinal = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      revisar();
      scrollTo(0, Math.round(document.documentElement.scrollHeight / 2)); await new Promise((r) => setTimeout(r, 300));
      res.medio = mini ? [...document.querySelectorAll(".inferior a, .inferior button")].filter((e) => { const b = e.getBoundingClientRect(), m = mini.getBoundingClientRect(); return b.top < m.bottom && b.bottom > m.top && b.left < m.right && b.right > m.left; }).length : 0;
      res.mini = mini ? Math.round(mini.getBoundingClientRect().height) : 0;
      return res;
    });
    const bien = r.alFinal && (r.mini > 0 || ruta === "/radio/") &&   // en /radio/ el reproductor es la página (sin barra flotante)
      r.problemas.length === 0 && r.medio === 0 && r.desborde <= 0;
    if (!bien) fallas++;
    console.log(`${bien ? "OK   " : "FALLA"} ${w}px ${ruta}: ${r.problemas.length ? "tapa → " + [...new Set(r.problemas)].join(" | ") : "no tapa nada al final de la página"}; menú inferior tapado: ${r.medio}; desborde ${r.desborde}px; barra ${r.mini}px`);
    if (ruta === "/" || !bien) await p.screenshot({ path: path.join(CAPTURAS, `solape-${w}${ruta.replace(/[^a-z]/g, "-")}.png`) });
  }
  await ctx.close();
}
await navegador.close();
console.log(fallas ? `${fallas} fallas` : "todo bien");
process.exitCode = fallas ? 1 : 0;
