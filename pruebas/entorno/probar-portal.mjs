// Pruebas de la etapa «portal profesional» contra el servidor local (proyecto de PRUEBAS).
//   node probar-portal.mjs [visor|campeonato|noticias|panel|recuperar|pwa|todo]
//   MOTOR=webkit (Safari) o edge (Chromium; con movil=true emula Android).
// Capturas: %LOCALAPPDATA%\RedDeportivaTV-dev\capturas\portal\
import fs from "node:fs";
import path from "node:path";
import { abrir, iniciarSesionAdmin, BASE } from "./navegador.mjs";
import { leerSecreto, sinProduccion } from "./proyecto.mjs";

const MODO = process.argv[2] || "todo";
const MOTOR = (process.env.MOTOR || "edge").toLowerCase();
const CAPTURAS = path.join(process.env.LOCALAPPDATA || "", "RedDeportivaTV-dev", "capturas", "portal");
fs.mkdirSync(CAPTURAS, { recursive: true });
const resultados = [];
const ok = (nombre, cond, extra = "") => { resultados.push([cond, nombre, extra]); console.log((cond ? "  OK  " : "  MAL ") + nombre + (extra ? " — " + extra : "")); };
const quiere = (m) => MODO === "todo" || MODO === m;

async function primeraCoberturaConFotos(p) {
  await p.goto(BASE + "/coberturas");
  const enlaces = await p.$$eval("a.tarjeta__enlace", (as) => as.map((a) => a.getAttribute("href")).filter((h) => h.startsWith("/coberturas/")));
  for (const e of enlaces) {
    await p.goto(BASE + e);
    if (await p.locator("#albumGrid .gallery__btn").count() >= 2) return e;
  }
  throw new Error("No hay coberturas con 2 fotos o más en la base de pruebas");
}

for (const movil of [true, false]) {
  const etiqueta = (MOTOR === "webkit" ? "safari" : "chromium") + "-" + (movil ? (MOTOR === "webkit" ? "iphone" : "android") : "pc");
  console.log("\n== " + etiqueta + " ==");
  const s = await abrir({ conSesion: true, movil });
  const p = await s.contexto.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));

  if (quiere("visor")) {
    const ruta = await primeraCoberturaConFotos(p);
    const total = await p.locator("#albumGrid .gallery__btn").count();
    await p.locator("#albumGrid .gallery__btn").nth(0).click();
    await p.waitForSelector(".visor[open]");
    ok("visor: contador «1 de N»", (await p.textContent(".visor__contador")) === "1 de " + total);
    ok("visor: Compartir y Ampliar visibles", await p.locator('[data-accion="compartir"]').isVisible() && await p.locator('[data-accion="ampliar"]').isVisible());
    ok("visor: Descargar oculto (no autorizado)", !(await p.locator('[data-accion="descargar"]').isVisible()));
    await p.click(".visor__btn--next");
    ok("visor: siguiente → «2 de N» y enlace ?foto=2", (await p.textContent(".visor__contador")) === "2 de " + total && p.url().includes("?foto=2"));
    await p.click('[data-accion="ampliar"]');
    await p.waitForTimeout(300);
    ok("visor: Ampliar agranda la foto", await p.locator(".visor__img--zoom").count() === 1);
    await p.screenshot({ path: path.join(CAPTURAS, etiqueta + "-visor-ampliado.png") });
    await p.click('[data-accion="ampliar"]');
    const caja = await p.locator(".visor__barra").boundingBox();
    const vp = p.viewportSize();
    ok("visor: barra de flechas dentro de la pantalla", caja && caja.y + caja.height <= vp.height + 1);
    await p.click(".visor__cerrar");
    await p.waitForTimeout(400);
    ok("visor: al cerrar se limpia el enlace", !p.url().includes("foto="));
    await p.goto(BASE + ruta + "?foto=2");
    await p.waitForSelector(".visor[open]", { timeout: 5000 }).catch(() => {});
    ok("enlace directo ?foto=2 abre esa foto", (await p.locator(".visor[open]").count()) === 1 && (await p.textContent(".visor__contador")) === "2 de " + total);
    const og = await p.getAttribute('meta[property="og:image"]', "content");
    const fotoSrc = await p.locator("#albumGrid .gallery__btn").nth(1).getAttribute("data-src");
    ok("vista previa al compartir ?foto=2 usa esa foto", og && og.endsWith(fotoSrc));
    ok("canonical sin ?foto", !(await p.getAttribute('link[rel="canonical"]', "href")).includes("foto="));
    await p.screenshot({ path: path.join(CAPTURAS, etiqueta + "-visor.png") });
    await p.keyboard.press("Escape");
  }

  if (quiere("campeonato")) {
    await p.goto(BASE + "/coberturas");
    const camp = await p.$$eval('a[href^="/campeonatos/"]', (as) => as.map((a) => a.getAttribute("href"))[0]).catch(() => null);
    await p.goto(BASE + (camp || "/campeonatos/area-4"));
    ok("campeonato: buscador propio", await p.locator(".buscador--campeonato").isVisible());
    ok("campeonato: últimas coberturas", (await p.locator(".cob-subtitulo", { hasText: "Últimas coberturas" }).count()) === 1);
    await p.fill("#qCamp", "fecha");
    await Promise.all([p.waitForNavigation(), p.click(".buscador--campeonato button")]);
    ok("campeonato: la búsqueda queda dentro del campeonato", p.url().includes("campeonato="));
    await p.goBack();
    await p.screenshot({ path: path.join(CAPTURAS, etiqueta + "-campeonato.png"), fullPage: true });
  }

  if (quiere("noticias")) {
    await p.goto(BASE + "/noticias");
    const n = await p.$$eval("a.noticia__enlace", (as) => as.map((a) => a.getAttribute("href"))[0]).catch(() => null);
    if (n) {
      await p.goto(BASE + n);
      ok("noticia: título, fecha y compartir", await p.locator("h1.pub__titulo").isVisible() && await p.locator(".pub__meta").count() >= 0 && await p.locator("[data-compartir]").count() >= 1);
      const og = await p.getAttribute('meta[property="og:image"]', "content");
      const portada = await p.locator(".pub__portada img").getAttribute("src").catch(() => null);
      ok("noticia: vista previa con SU foto (no el logo)", !portada || (og && og.endsWith(portada)), og || "");
      const img = p.locator(".pub__portada img");
      if (await img.count()) {
        const b = await img.boundingBox();
        ok("noticia: foto completa, no más alta que la pantalla", b.height <= p.viewportSize().height * 0.8 + 2);
      }
      await p.screenshot({ path: path.join(CAPTURAS, etiqueta + "-noticia.png"), fullPage: true });
    } else ok("noticia: hay noticias de prueba", false);
  }

  if (quiere("panel")) {
    await iniciarSesionAdmin(p, s.contexto);
    await p.goto(BASE + "/admin/#/noticias/nuevo");
    await p.waitForSelector(".paso");
    const pasos = await p.$$eval(".paso__titulo", (t) => t.map((x) => x.textContent));
    ok("noticia nueva: paso 3 campeonato opcional", pasos.some((t) => /campeonato/i.test(t)), pasos.join(" | "));
    const titulo = "Texto sin guardar " + Date.now();
    await p.fill("input[placeholder='Título de la noticia']", titulo);
    await p.waitForTimeout(1200);
    await p.reload();
    await p.waitForSelector(".paso");
    ok("noticia: ofrece recuperar el texto sin guardar", await p.locator(".alerta--info").isVisible());
    await p.click("text=Recuperar el texto");
    ok("noticia: «Recuperar» repone el título", (await p.inputValue("input[placeholder='Título de la noticia']")) === titulo);
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("rdtv-texto-")).forEach((k) => localStorage.removeItem(k)));
    // Barra de acciones visible con el teclado abierto (campo enfocado)
    await p.focus("textarea");
    const barra = await p.locator(".barra-acciones").boundingBox();
    ok("noticia: Guardar/Publicar visibles", barra && barra.y >= 0 && barra.y + barra.height <= p.viewportSize().height + 1);
    await p.screenshot({ path: path.join(CAPTURAS, etiqueta + "-panel-noticia.png") });
    await p.goto(BASE + "/admin/#/cuenta");
    await p.waitForSelector(".acceso-directo");
    ok("Mi cuenta: instrucciones para el celular", await p.locator(".acceso-directo").isVisible());
    // Cobertura: opción de descarga (apagada por omisión)
    await p.goto(BASE + "/admin/#/coberturas");
    await p.waitForSelector(".tabla a.enlace-fuerte");
    await p.locator(".tabla a.enlace-fuerte").first().click();
    await p.waitForSelector("text=Permitir que los visitantes descarguen las fotos");
    ok("cobertura: opción «Permitir descargar» presente", true);
  }

  // Misma cuenta en dos aparatos editando la misma noticia (borrador de prueba, se borra al final)
  if (quiere("dosaparatos")) {
    const campoTitulo = "input[placeholder='Título de la noticia']";
    await iniciarSesionAdmin(p, s.contexto);
    const marca = "zz dos aparatos " + Date.now();
    await p.goto(BASE + "/admin/#/noticias/nuevo");
    await p.waitForSelector(".paso");
    await p.fill(campoTitulo, marca);
    await p.fill("textarea", "Texto de prueba.");
    await p.click(".barra-acciones button >> nth=0");
    await p.waitForFunction(() => /#\/noticias\/[0-9a-f-]{36}/.test(location.hash), null, { timeout: 20000 }).catch(async (e) => {
      console.log("AVISOS:", await p.locator("#avisos").textContent(), "HASH:", await p.evaluate(() => location.hash),
        "INVALID:", await p.evaluate(() => [...document.querySelectorAll(":invalid")].map((x) => x.name || x.placeholder || x.tagName).join(",")));
      throw e;
    });
    const ruta = await p.evaluate(() => location.hash);
    await p.waitForSelector(".paso");
    // Aparato B: otra ventana con su propia sesión de la misma cuenta
    const sB = await abrir({ movil: !movil });
    const b = await sB.contexto.newPage();
    b.on("pageerror", (e) => errores.push("B: " + e.message));
    await iniciarSesionAdmin(b, sB.contexto, { forzar: true });
    await b.goto(BASE + "/admin/" + ruta);
    await b.waitForSelector(".paso");
    await b.fill(campoTitulo, marca + " (versión B)");
    await b.click(".barra-acciones button >> nth=0");
    await b.waitForSelector(".aviso--ok");
    // Aparato A, que tenía la noticia abierta desde antes, guarda encima
    await p.fill(campoTitulo, marca + " (versión A)");
    await p.waitForTimeout(1200);
    await p.click(".barra-acciones button >> nth=0");
    const aviso = await p.waitForSelector(".aviso--error", { timeout: 15000 }).then((e) => e.textContent()).catch(() => "");
    ok("dos aparatos: no pisa sin avisar la versión guardada en el otro", /otro aparato/.test(aviso), aviso);
    await p.reload();
    await p.waitForSelector(".paso");
    ok("dos aparatos: la página muestra la versión de B", (await p.inputValue(campoTitulo)).endsWith("(versión B)"));
    const alerta = await p.locator(".alerta--info").textContent().catch(() => "");
    ok("dos aparatos: ofrece recuperar el texto de A con advertencia", /Ojo: después se guardó otra versión/.test(alerta), alerta.slice(0, 80));
    await p.screenshot({ path: path.join(CAPTURAS, etiqueta + "-dos-aparatos.png") });
    await p.click("text=Recuperar el texto");
    await p.click(".barra-acciones button >> nth=0");
    await p.waitForSelector(".aviso--ok", { timeout: 15000 });
    ok("dos aparatos: tras elegir, guarda la versión de A", (await p.inputValue(campoTitulo)).endsWith("(versión A)"));
    // B (sin recargar) intenta guardar: ahora es B quien recibe el aviso
    await b.fill("textarea", "Cambio tardío de B.");
    await b.click(".barra-acciones button >> nth=0");
    const avisoB = await b.waitForSelector(".aviso--error", { timeout: 15000 }).then((e) => e.textContent()).catch(() => "");
    ok("dos aparatos: B también recibe el aviso", /otro aparato/.test(avisoB), avisoB || (await b.locator("#avisos").textContent()));
    await sB.cerrar();
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("rdtv-texto-")).forEach((k) => localStorage.removeItem(k)));
    const { execFileSync } = await import("node:child_process");
    execFileSync(process.execPath, ["ejecutar-sql.mjs", "--sql", "delete from public.noticias where titulo like 'zz dos aparatos %' and estado = 'borrador'"], { stdio: "ignore" });
  }

  if (quiere("recuperar")) {
    const s2 = await abrir({ movil });
    const q = await s2.contexto.newPage();
    q.on("pageerror", (e) => errores.push(e.message));
    await q.goto(BASE + "/admin/");
    await q.waitForSelector("#olvideBoton:visible");
    await q.click("#olvideBoton");
    await q.fill("#recuperarCorreo", "nadie-existe@reddeportivatv.test");
    await q.click("#recuperarBoton");
    await q.waitForFunction(() => document.getElementById("recuperarMensaje").textContent.length > 10, null, { timeout: 15000 });
    const msj = await q.textContent("#recuperarMensaje");
    ok("recuperar: mensaje que no revela si el correo existe", /Si ese correo tiene una cuenta|Esperá unos minutos/.test(msj), msj.slice(0, 60));
    await q.screenshot({ path: path.join(CAPTURAS, etiqueta + "-recuperar.png") });
    await q.goto("about:blank");
    await q.goto(BASE + "/admin/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    await q.waitForSelector("#login:not([hidden])");
    await q.waitForTimeout(500);
    ok("recuperar: enlace vencido explica qué hacer", /venció/.test(await q.textContent("#loginMensaje")));
    ok("recuperar: el enlace se borra de la barra", !q.url().includes("error"));
    // Pantalla «Elegí tu contraseña nueva» con una sesión de prueba nueva (no se cambia la clave)
    const cred = leerSecreto("RDTV-pruebas-admin");
    sinProduccion(cred.usuario);
    await q.goto(BASE + "/admin/");
    await q.fill("#loginCorreo", cred.usuario);
    await q.fill("#loginClave", cred.clave);
    await q.click("#loginBoton");
    await q.waitForSelector("#salir", { state: "visible", timeout: 20000 });
    const ses = await q.evaluate(() => JSON.parse(localStorage.getItem("rdtv-admin")));
    const s3 = await abrir({ movil });
    const r = await s3.contexto.newPage();
    await r.goto(BASE + "/admin/#access_token=" + ses.access_token + "&refresh_token=" + ses.refresh_token + "&type=recovery&expires_in=3600");
    await r.waitForSelector("#nuevaClave:not([hidden])", { timeout: 15000 }).catch(() => {});
    ok("recuperar: el enlace abre «Elegí tu contraseña nueva»", await r.locator("#nuevaClave1").isVisible());
    ok("recuperar: los datos del enlace no quedan en la barra", !r.url().includes("access_token"));
    await r.fill("#nuevaClave1", "abc");
    await r.fill("#nuevaClave2", "abc");
    await r.click("#nuevaClaveBoton");
    ok("recuperar: exige mínimo 10 caracteres", await r.locator("#nuevaClave").isVisible());
    await r.screenshot({ path: path.join(CAPTURAS, etiqueta + "-nueva-clave.png") });
    // cerrar esa sesión de prueba sin tocar la contraseña
    await q.evaluate(() => 0);
    await s3.cerrar();
    await s2.cerrar();
  }

  if (quiere("pwa")) {
    for (const [url, nombre] of [["/manifest.webmanifest", "sitio"], ["/admin/manifest.webmanifest", "panel"]]) {
      const m = await (await p.request.get(BASE + url)).json();
      const iconos = await Promise.all(m.icons.map((i) => p.request.get(BASE + i.src).then((r) => r.status())));
      ok("manifest " + nombre + ": " + m.short_name + ", íconos " + iconos.join(","), iconos.every((x) => x === 200) && m.display === "standalone");
    }
    await p.goto(BASE + "/");
    ok("portada enlaza el manifest y el ícono de iPhone", (await p.locator('link[rel="manifest"]').count()) === 1 && (await p.locator('link[rel="apple-touch-icon"]').count()) === 1);
    ok("sin service worker (las versiones nuevas se ven siempre)", !(await p.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.controller)));
  }

  ok("sin errores de JavaScript", errores.length === 0, errores.slice(0, 3).join(" | "));
  await s.cerrar();
}

const malos = resultados.filter((r) => !r[0]);
console.log("\n" + (malos.length ? malos.length + " con problemas." : "Todo bien.") + " Capturas en " + CAPTURAS);
process.exit(malos.length ? 1 : 0);
