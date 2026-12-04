// Pruebas de las mejoras de diciembre (solo contra el proyecto de PRUEBAS, servidor local 8140).
//   node probar-mejoras.mjs formularios   → todas las ventanas del panel en varios tamaños
//   node probar-mejoras.mjs rapida        → publicación rápida con 3 fotos chicas generadas
//   node probar-mejoras.mjs capturas      → capturas del inicio del panel y de «Publicar fotos»
// Usa pocas fotos y muy livianas (cuota de Supabase).
import fs from "node:fs";
import path from "node:path";
import { abrir, iniciarSesionAdmin, BASE } from "./navegador.mjs";

const modo = process.argv[2] || "formularios";
const CAPTURAS = path.join(process.env.LOCALAPPDATA || ".", "RedDeportivaTV-dev", "capturas", "mejoras");
fs.mkdirSync(CAPTURAS, { recursive: true });
let fallas = 0;
const ok = (cond, texto) => { console.log((cond ? "  OK  " : "FALLA ") + texto); if (!cond) fallas++; };

const TAMANOS = [
  { n: "320x568", width: 320, height: 568, movil: true },
  { n: "iPhone13-barras", width: 390, height: 664, movil: true },
  { n: "iPhone13-teclado", width: 390, height: 420, movil: true },
  { n: "iPhone13-completo", width: 390, height: 844, movil: true },
  { n: "430x932", width: 430, height: 932, movil: true },
  { n: "horizontal", width: 844, height: 390, movil: true },
  { n: "tablet", width: 768, height: 1024, movil: true },
  { n: "pc", width: 1366, height: 768, movil: false }
];

async function sesion(movil) {
  const s = await abrir({ conSesion: true, movil });
  const pagina = await s.contexto.newPage();
  await iniciarSesionAdmin(pagina, s.contexto);
  return { ...s, pagina };
}

/* Abre cada formulario en ventana y comprueba que el último campo y todos los
   botones de la fila final estén dentro del área visible y se puedan tocar. */
async function formularios() {
  const s = await sesion(true);
  const p = s.pagina;
  const casos = [
    ["campeonatos", "Nuevo campeonato"], ["categorias", "Nueva categoría"],
    ["jornadas", "Nueva jornada"], ["partidos", "Nuevo partido"], ["envivo", "Nueva transmisión"], ["dias", "Nueva cobertura"]
  ];
  for (const t of TAMANOS) {
    await p.setViewportSize({ width: t.width, height: t.height });
    for (const [seccion, textoBoton] of casos) {
      await p.goto(`${BASE}/admin/#/${seccion}`);
      await p.waitForSelector("#principal .cabecera, #principal h1", { timeout: 20000 });
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.waitForTimeout(400); // la lista termina de dibujarse (WebKit es más lento)
      const btn = p.locator("#principal").getByRole("button", { name: new RegExp(textoBoton.split(" ")[1], "i") }).first();
      const alt = p.locator("#principal a, #principal button").filter({ hasText: /^\+?\s*Nuev[oa]/ }).first();
      await btn.or(alt).first().waitFor({ timeout: 10000 }).catch(() => {});
      const objetivo = (await btn.count()) ? btn : alt;
      if (!(await objetivo.count())) { ok(false, `${t.n} ${seccion}: no encontré el botón para abrir el formulario`); continue; }
      await objetivo.click();
      const dlg = p.locator("dialog[open]");
      await dlg.waitFor({ timeout: 8000 });
      // Bajar hasta el final del contenido de la ventana
      await p.evaluate(() => { const c = document.querySelector("dialog[open] .dlg__cuerpo"); c.scrollTop = c.scrollHeight; });
      await p.waitForTimeout(150);
      const r = await p.evaluate(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        const d = document.querySelector("dialog[open]");
        const dentro = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.top >= -1 && b.left >= -1 && b.bottom <= vh + 1 && b.right <= vw + 1; };
        const tocable = (el) => { const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const e = document.elementFromPoint(x, y); return e === el || el.contains(e); };
        const botones = [...d.querySelectorAll(".acciones--pie .btn, .acciones--pie button")];
        const campos = [...d.querySelectorAll(".dlg__cuerpo input:not([type=hidden]):not([hidden]), .dlg__cuerpo select, .dlg__cuerpo textarea")].filter((x) => x.offsetParent && !x.closest("details:not([open])"));
        const ultimo = campos[campos.length - 1];
        return {
          pie: botones.length,
          botonesOk: botones.every((b) => dentro(b) && tocable(b)),
          altos: botones.map((b) => Math.round(b.getBoundingClientRect().height)),
          ultimoOk: !ultimo || dentro(ultimo),
          ventanaOk: dentro(d.querySelector(".dlg__cabeza")),
          scrollX: document.documentElement.scrollWidth > vw + 1
        };
      });
      ok(r.pie > 0 && r.botonesOk && r.ultimoOk && r.ventanaOk && !r.scrollX,
        `${t.n} ${seccion}: botones del pie ${r.pie} visibles y tocables=${r.botonesOk} (alto ${r.altos.join("/")} px), último campo visible=${r.ultimoOk}, cabecera=${r.ventanaOk}, sin desplazamiento lateral=${!r.scrollX}`);
      if (t.n === "iPhone13-barras" || t.n === "iPhone13-teclado") await p.screenshot({ path: path.join(CAPTURAS, `form-${seccion}-${t.n}.png`) });
      await p.keyboard.press("Escape");
      await p.waitForTimeout(100);
    }
  }
  await s.cerrar();
}

async function fotosDePrueba(p, n) {
  const datos = await p.evaluate((n) => Array.from({ length: n }, (_, i) => {
    const c = document.createElement("canvas"); c.width = 480; c.height = 320;
    const g = c.getContext("2d");
    g.fillStyle = ["#1b5e20", "#0d47a1", "#b71c1c", "#4a148c"][i % 4]; g.fillRect(0, 0, 480, 320);
    g.fillStyle = "#fff"; g.font = "bold 64px sans-serif"; g.fillText("Prueba " + (i + 1), 60, 180);
    return c.toDataURL("image/jpeg", 0.6).split(",")[1];
  }), n);
  return datos.map((b, i) => ({ name: `prueba-${i + 1}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b, "base64") }));
}

async function rapida() {
  const s = await sesion(true);
  const p = s.pagina;
  await p.setViewportSize({ width: 390, height: 664 });
  await p.goto(`${BASE}/admin/#/publicar`);
  await p.waitForSelector(".rap-opciones button");
  await p.screenshot({ path: path.join(CAPTURAS, "rapida-1-vacia.png"), fullPage: true });
  // Campeonato nuevo escrito en el mismo formulario
  await p.getByRole("radio", { name: /Otro o nuevo|Elegir o crear/ }).click();
  const nombre = "Prueba rápida " + new Date().toISOString().slice(5, 16).replace(/[-:T]/g, "");
  await p.getByPlaceholder("Nombre del campeonato nuevo").fill(nombre);
  // Fotos: 3 + una repetida
  const fotos = await fotosDePrueba(p, 3);
  await p.setInputFiles("#rapFotos", [...fotos, fotos[0]]);
  await p.waitForFunction(() => document.querySelectorAll(".rap-mini").length === 3);
  ok(true, "3 fotos elegidas (la repetida se descartó)");
  await p.locator(".rap-mini__foto").nth(1).click(); // portada = segunda
  await p.locator(".rap-mas summary").click();
  await p.getByPlaceholder("Ej. Fecha 5, Final, Inauguración").fill("Fecha 5");
  const titulo = await p.locator(".rap input[required]").inputValue();
  ok(/Fecha 5/.test(titulo) && titulo.includes(nombre), "título sugerido: " + titulo);
  await p.screenshot({ path: path.join(CAPTURAS, "rapida-2-lista.png"), fullPage: true });
  const pub = p.locator(".rap-acciones .btn--primary");
  const caja = await pub.boundingBox();
  ok(caja && caja.y + caja.height <= 664 && caja.height >= 48, `botón Publicar visible al pie (y=${caja && Math.round(caja.y)}, alto=${caja && Math.round(caja.height)})`);
  await pub.dblclick(); // doble toque: no debe duplicar
  await p.waitForSelector(".rap-listo", { timeout: 90000 });
  await p.screenshot({ path: path.join(CAPTURAS, "rapida-3-listo.png"), fullPage: true });
  const enlace = await p.locator(".rap-listo a.btn--primary").getAttribute("href");
  ok(Boolean(enlace), "enlace a la cobertura: " + enlace);
  const r = await p.request.get(BASE + enlace);
  ok(r.status() === 200, "la cobertura pública responde " + r.status());
  const html = await r.text();
  ok(html.includes("Fecha 5"), "la página pública muestra el título");
  // En la base: una sola cobertura con ese campeonato, 3 fotos, publicada, portada = 2.ª
  const info = await p.evaluate(async (nombre) => {
    const m = await import("/admin/js/estado.js");
    const sb = m.app.sb;
    const { data: c } = await sb.from("campeonatos").select("id").eq("nombre", nombre);
    const { data: a } = await sb.from("albumes").select("id,tipo,estado,visible,portada_path,fotos(path,orden)").eq("campeonato_id", c[0].id);
    return { campeonatos: c.length, albumes: a.length, a: a[0] };
  }, nombre);
  ok(info.campeonatos === 1 && info.albumes === 1, `sin duplicados: ${info.campeonatos} campeonato, ${info.albumes} cobertura`);
  const ord = (info.a.fotos || []).sort((x, y) => x.orden - y.orden);
  ok(ord.length === 3 && info.a.estado === "publicada" && info.a.visible && info.a.tipo === "campeonato", `3 fotos, publicada, tipo ${info.a.tipo}`);
  ok(ord[1] && info.a.portada_path === ord[1].path, "portada = la foto elegida");
  console.log("Cobertura de prueba:", enlace, "(campeonato", nombre + ")");
  await s.cerrar();
}

async function capturas() {
  for (const t of [TAMANOS[1], TAMANOS[7]]) {
    const s = await sesion(t.movil);
    const p = s.pagina;
    await p.setViewportSize({ width: t.width, height: t.height });
    for (const r of ["inicio", "publicar", "coberturas"]) {
      await p.goto(`${BASE}/admin/#/${r}`);
      await p.waitForTimeout(1800);
      await p.screenshot({ path: path.join(CAPTURAS, `panel-${r}-${t.n}.png`), fullPage: r !== "coberturas" });
    }
    await s.cerrar();
  }
}

/* Sitio público: portada y buscador, en celular y computadora. Comprueba que no
   haya desplazamiento horizontal y que la cabecera de la portada no tape todo. */
async function portada() {
  for (const t of [TAMANOS[1], TAMANOS[0], TAMANOS[7]]) {
    const s = await abrir({ movil: t.movil });
    const p = await s.contexto.newPage();
    await p.setViewportSize({ width: t.width, height: t.height });
    const errores = [];
    p.on("pageerror", (e) => errores.push(e.message));
    for (const [n, url] of [["inicio", "/"], ["buscar", "/coberturas?q=area+4+fecha+5"], ["lupa", "/coberturas#buscar"]]) {
      await p.goto(BASE + url, { waitUntil: "networkidle" });
      await p.waitForTimeout(600);
      const m = await p.evaluate(() => {
        const port = document.querySelector(".portada");
        const not = document.querySelector("#ultimas-noticias");
        return {
          ancho: document.documentElement.scrollWidth - window.innerWidth,
          altoPortada: port ? Math.round(port.getBoundingClientRect().height) : 0,
          noticiasVisibles: not ? !not.hidden : null,
          foco: document.activeElement && document.activeElement.id
        };
      });
      ok(m.ancho <= 0, `${t.n} ${n}: sin desplazamiento horizontal (${m.ancho})`);
      if (n === "inicio") {
        ok(m.altoPortada <= Math.max(600, t.height * 0.8), `${t.n}: portada de ${m.altoPortada}px`);
        ok(m.noticiasVisibles !== false, `${t.n}: noticias visibles`);
      }
      if (n === "lupa") ok(m.foco === "q", `${t.n}: la lupa deja el cursor en el buscador`);
      await p.screenshot({ path: path.join(CAPTURAS, `sitio-${n}-${t.n}.png`), fullPage: n !== "lupa" });
    }
    ok(!errores.length, `${t.n}: sin errores de JavaScript ${errores.join(" | ")}`);
    await s.cerrar();
  }
}

/* Todas las secciones del panel: misma estructura, botones grandes y nada tapado. */
async function panel() {
  for (const t of [TAMANOS[1], TAMANOS[2], TAMANOS[0], TAMANOS[7]]) {
    const s = await sesion(t.movil);
    const p = s.pagina;
    const errores = [];
    p.on("pageerror", (e) => errores.push(e.message));
    await p.setViewportSize({ width: t.width, height: t.height });
    await p.goto(BASE + "/admin/#/coberturas");
    await p.waitForSelector("#principal .tabla a.enlace-fuerte", { timeout: 20000 }).catch(() => {});
    const idCob = await p.evaluate(() => (document.querySelector('#principal a[href^="#/coberturas/"]:not([href$="nueva"])') || {}).getAttribute?.("href"));
    await p.goto(BASE + "/admin/#/noticias");
    await p.waitForSelector("#principal .tabla a.enlace-fuerte", { timeout: 20000 }).catch(() => {});
    const idNot = await p.evaluate(() => (document.querySelector('#principal a[href^="#/noticias/"]:not([href$="nuevo"])') || {}).getAttribute?.("href"));
    const rutas = ["inicio", "publicar", "coberturas", "noticias", "noticias/nuevo", "envivo", "dias", "campeonatos", "categorias", "jornadas", "partidos", "cuenta"];
    if (idCob) rutas.push(idCob.slice(2));
    if (idNot) rutas.push(idNot.slice(2));
    for (const r of rutas) {
      await p.goto(BASE + "/admin/#/" + r);
      await p.waitForSelector("#principal .encabezado h1", { timeout: 20000 }).catch(() => {});
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.waitForTimeout(500);
      const m = await p.evaluate(() => {
        const vw = innerWidth, vh = innerHeight;
        const main = document.getElementById("principal");
        const visibles = [...main.querySelectorAll(".btn, button")].filter((b) => b.offsetParent && !b.closest("details:not([open])") && !b.closest(".rap-mini") && !b.closest(".titulo-sugerido"));
        const chicos = visibles.filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => b.textContent.trim().slice(0, 20));
        const barra = main.querySelector(".barra-acciones");
        let barraOk = true, barraN = 0;
        if (barra && getComputedStyle(barra).position === "fixed") {
          const bs = [...barra.querySelectorAll(".btn")];
          barraN = bs.length;
          barraOk = bs.every((b) => { const x = b.getBoundingClientRect(); const e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return x.bottom <= vh + 1 && x.right <= vw + 1 && x.left >= -1 && (e === b || b.contains(e)); });
        }
        return {
          h1: !!main.querySelector(".encabezado h1"), guia: !!main.querySelector(".encabezado .guia"),
          ancho: document.documentElement.scrollWidth - vw, chicos, barraOk, barraN
        };
      });
      const guiaOpcional = /^(coberturas|noticias)\/[0-9a-f-]{36}$/.test(r) || r === "publicar";
      ok(m.h1 && (m.guia || guiaOpcional) && m.ancho <= 0 && !m.chicos.length && m.barraOk,
        `${t.n} ${r}: encabezado=${m.h1} guía=${m.guia} desborde=${m.ancho} botones chicos=[${m.chicos.join(", ")}] barra fija=${m.barraN ? (m.barraOk ? m.barraN + " visibles" : "TAPADA") : "—"}`);
      if (t.n === "iPhone13-barras" || t.n === "pc") await p.screenshot({ path: path.join(CAPTURAS, `r2-${r.replace(/\//g, "_").slice(0, 40)}-${t.n}.png`), fullPage: true });
    }
    ok(!errores.length, `${t.n}: sin errores de JavaScript ${errores.slice(0, 3).join(" | ")}`);
    await s.cerrar();
  }
}

const tareas = { formularios, rapida, capturas, portada, panel };
await tareas[modo]();
console.log(fallas ? `\n${fallas} problema(s).` : "\nTodo bien.");
console.log("Capturas en", CAPTURAS);
process.exit(fallas ? 1 : 0);
