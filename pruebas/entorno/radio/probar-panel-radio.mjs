// Prueba del panel «Radio en vivo» contra el proyecto de PRUEBAS (y que el resto del panel siga funcionando).
// Requiere: servidor-local.mjs (8140) y una fuente de audio en el montaje configurado:
//   node radio/icecast-simulado.mjs --generador        (o Icecast real: AUDIO=http://127.0.0.1:8000)
//   node radio/probar-panel-radio.mjs
// Deja la radio CONFIGURADA y APAGADA al terminar.
import fs from "node:fs";
import path from "node:path";
import { abrir, iniciarSesionAdmin, BASE } from "../navegador.mjs";

const AUDIO = process.env.AUDIO || "http://127.0.0.1:8150";
const CAPTURAS = path.join(process.env.LOCALAPPDATA || ".", "RedDeportivaTV-dev", "capturas", "radio");
const ICONO = path.resolve("../../assets/img/iconos/icono-192.png");
fs.mkdirSync(CAPTURAS, { recursive: true });

let fallas = 0;
const ok = (c, t, x = "") => { console.log(`${c ? "OK   " : "FALLA"} ${t}${x ? " — " + x : ""}`); if (!c) fallas++; };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const api = (metodo, clave, cuerpo) => fetch(BASE + "/api/radio/control", {
  method: metodo, headers: Object.assign({ Authorization: "Bearer " + clave }, cuerpo ? { "Content-Type": "application/json" } : {}),
  body: cuerpo ? JSON.stringify(cuerpo) : undefined
}).then(async (r) => ({ estado: r.status, json: await r.json().catch(() => null) }));
const enVivo = () => fetch(BASE + "/api/en-vivo", { cache: "no-store" }).then((r) => r.json());

const { contexto, cerrar } = await abrir({ conSesion: true });
const p = await contexto.newPage();
const errores = [];
p.on("pageerror", (e) => errores.push(e.message));
p.on("console", (m) => { if (m.type() === "error" && !/favicon|net::ERR_ABORTED|Las direcciones deben empezar/.test(m.text())) errores.push("consola: " + m.text().slice(0, 140)); });
await iniciarSesionAdmin(p, contexto);
const aviso = async (re) => { try { await p.locator(".aviso", { hasText: re }).first().waitFor({ timeout: 8000 }); return true; } catch { return false; } };
const abrirPlegado = async (texto) => { const s = p.locator("summary", { hasText: texto }); await s.click(); await esperar(400); };

try {
  /* 1. Entrada a la sección */
  await p.goto(BASE + "/admin/#/radio");
  await p.waitForSelector("h1:has-text('Radio en vivo')", { timeout: 15000 });
  ok(await p.locator(".menu a[href='#/radio']").count() === 1, "El menú tiene «Radio en vivo»");
  await p.waitForSelector(".rd-estado h2", { timeout: 10000 });
  if (await p.locator(".rd-estado button", { hasText: "Apagar la radio" }).count()) {   // quedó prendida de una corrida anterior
    await p.locator(".rd-estado button", { hasText: "Apagar la radio" }).click();
    await p.locator("dialog[open] button", { hasText: "Apagar" }).click(); await esperar(1200);
  }
  ok(/apagada/i.test(await p.locator(".rd-estado h2").innerText()), "Estado inicial: «Radio apagada»", await p.locator(".rd-estado h2").innerText());
  ok(!(await enVivo()).radio.al_aire, "Web: sin «en vivo» con la radio apagada");

  /* 2. Servidor de audio */
  await abrirPlegado("Servidor de audio");
  const tecnica = p.locator("details:has(summary:has-text('Servidor de audio'))");
  await tecnica.locator("input[type=url]").nth(0).fill("http://radio.ejemplo.com/vivo");
  await tecnica.locator("button[type=submit]").click();
  ok(await aviso(/https/), "Rechaza una dirección http pública");
  await tecnica.locator("input[type=url]").nth(0).fill(AUDIO + "/vivo");
  await tecnica.locator("input[type=url]").nth(1).fill(AUDIO + "/status-json.xsl");
  await tecnica.locator("input[type=number]").fill("8");
  await tecnica.locator("button[type=submit]").click();
  ok(await aviso(/Servidor de audio guardado/), "Guarda el servidor de audio (dirección, estado, atraso)");

  /* 3. Partido desde los catálogos existentes */
  const selects = p.locator("form select");
  // El primer campeonato que tenga partidos cargados
  const nCamp = await selects.nth(0).locator("option").count();
  for (let i = 1; i < nCamp; i++) {
    await selects.nth(0).selectOption(await selects.nth(0).locator("option").nth(i).getAttribute("value"));
    await esperar(250);
    if (await selects.nth(3).locator("option").count() > 1) break;
  }
  const opcPartido = selects.nth(3).locator("option");
  const nPartidos = await opcPartido.count();
  ok(nPartidos > 1, "Los partidos salen de los catálogos existentes", (nPartidos - 1) + " partidos");
  const partidoTexto = await opcPartido.nth(1).innerText();
  await selects.nth(3).selectOption(await opcPartido.nth(1).getAttribute("value"));
  await p.locator("button", { hasText: "Guardar partido" }).click();
  ok(await aviso(/Partido guardado/), "Guarda el partido", partidoTexto);

  /* 4. Prender → «Al aire» cuando llega el audio */
  await p.locator(".rd-estado button", { hasText: "Prender la radio" }).click();
  ok(await aviso(/Radio prendida/), "Prende la radio");
  let alAire = false;
  for (let i = 0; i < 20 && !alAire; i++) { await esperar(1000); alAire = /al aire/i.test(await p.locator(".rd-estado h2").innerText()); }
  ok(alAire, "Pasa solo a «Al aire» al confirmar el audio el servidor");
  const cifras = await p.locator(".rd-estado .rd-cifras").innerText();
  ok(/Recibe audio\s*Sí/.test(cifras) && /Oyentes ahora\s*\d/.test(cifras), "Muestra recibe audio y oyentes", cifras.replace(/\s+/g, " "));
  const w = await enVivo();
  ok(w.radio.al_aire && w.radio.local && w.radio.audio_url === AUDIO + "/vivo", "Web: «al aire» con el partido elegido", `${w.radio.local} vs ${w.radio.visitante}`);
  ok(w.radio.video_url === null || w.en_vivo.length > 0, "Web: sin video en vivo no ofrece «Ver»", String(w.radio.video_url));

  /* 5. Marcador y reloj */
  await p.locator("button", { hasText: "Borrar marcador" }).click(); await esperar(900);
  const mas = p.locator(".rd-gol").first().locator("button", { hasText: "+" });
  await mas.click(); await esperar(700); await mas.click(); await esperar(700);
  await p.locator(".rd-gol").first().locator("button", { hasText: "−" }).click(); await esperar(900);
  ok((await p.locator(".rd-gol__num").first().innerText()) === "1" && (await p.locator(".rd-gol__num").nth(1).innerText()) === "0", "Botones de gol (+, +, −) → 1-0");
  const w2 = await enVivo();
  ok(JSON.stringify(w2.radio.marcador) === "[1,0]" && w2.radio.cambio && w2.radio.retraso === 8, "Web: marcador nuevo con su atraso de 8 s", JSON.stringify({ m: w2.radio.marcador, c: w2.radio.cambio }));
  await p.locator("button", { hasText: "Iniciar reloj" }).click();
  await esperar(2500);
  const r1 = await p.locator(".rd-reloj").innerText();
  ok(r1 !== "00:00", "El reloj corre", r1);
  await p.locator("button", { hasText: "Pausar reloj" }).click(); await esperar(800);
  const r2 = await p.locator(".rd-reloj").innerText(); await esperar(1500);
  ok(r2 === await p.locator(".rd-reloj").innerText(), "El reloj se pausa", r2);
  await p.locator("select").filter({ has: p.locator("option[value='2T']") }).selectOption("2T");
  ok(await aviso(/Período: 2T/), "Período 2T");

  /* 6. Escudo (se reutiliza por equipo) */
  const tarjeta = p.locator(".rd-escudo").first();
  await tarjeta.locator("input[type=file]").setInputFiles(ICONO);
  ok(await aviso(/Escudo guardado/), "Sube el escudo del local");
  await esperar(500);
  const src = await tarjeta.locator("img").getAttribute("src").catch(() => null);
  ok(/^\/img\/radio\/escudos\/[0-9a-f-]{36}\.(png|webp|jpg)$/.test(src || ""), "El escudo se sirve por /img/radio/", src);
  const img = await fetch(BASE + src);
  ok(img.ok && /image\//.test(img.headers.get("content-type") || ""), "La imagen del escudo responde", img.status + " " + img.headers.get("content-type"));

  /* 7. Patrocinadores */
  await abrirPlegado("Patrocinadores");
  await p.locator("button", { hasText: "Agregar patrocinador" }).click();
  const dlg = p.locator("dialog[open]");
  await dlg.locator("input[type=text]").first().fill("Ferretería Prueba");
  await dlg.locator("input[type=file]").setInputFiles(ICONO);
  await dlg.locator("input[type=url]").fill("https://ejemplo.com");
  await dlg.locator("label", { hasText: "Exclusivo" }).locator("input").check();
  await dlg.locator("button[type=submit]").click();
  ok(await aviso(/Patrocinador guardado/), "Agrega un patrocinador con logo");
  ok(await p.locator(".rd-patro li", { hasText: "Ferretería Prueba" }).first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false), "Aparece en la lista");
  const w3 = await enVivo();
  ok(w3.radio.patrocinadores.length === 1 && w3.radio.patrocinadores[0].exclusivo && /^\/img\/radio\/patrocinadores\//.test(w3.radio.patrocinadores[0].logo || ""), "Web: patrocinador exclusivo con logo");

  // Editar → Eliminar (limpia lo que se creó)
  await p.locator(".rd-patro li", { hasText: "Ferretería Prueba" }).locator("button", { hasText: "Editar" }).click();
  await p.locator("dialog[open] button", { hasText: "Eliminar" }).click();
  await p.locator("dialog[open] button", { hasText: "Eliminar" }).last().click();
  ok(await aviso(/Patrocinador eliminado/), "Elimina el patrocinador (con confirmación)");

  /* 8. Estadísticas */
  await abrirPlegado("Estadísticas");
  await esperar(1200);
  ok(/Transmisiones/.test(await p.locator("details:has(summary:has-text('Estadísticas'))").innerText()), "Estadísticas visibles");

  /* 9. Claves de Broadcast Studio + API */
  await abrirPlegado("Claves para RDTV Broadcast Studio");
  await p.locator("button", { hasText: "Crear clave" }).click();
  const nombreClave = "Prueba automática " + Date.now();
  await p.locator("dialog[open] input[type=text]").fill(nombreClave);
  await p.locator("dialog[open] button[type=submit]").click();
  await p.waitForSelector("dialog[open] input.rd-clave", { timeout: 10000 });
  const clave = await p.locator("dialog[open] input.rd-clave").inputValue();
  ok(/^rdtvr_[0-9a-f]{64}$/.test(clave), "Crea una clave y la muestra una vez");
  await p.locator("dialog[open] button", { hasText: "Listo" }).click();
  const g = await api("GET", clave);
  ok(g.estado === 200 && g.json.ok && g.json.estado.habilitada === true, "API: clave válida lee el estado", String(g.estado));
  const pm = await api("POST", clave, { accion: "marcador", datos: { local: 2, visitante: 0 } });
  ok(pm.estado === 200 && JSON.stringify(pm.json.estado.marcador) === "[2,0]", "API: clave válida cambia el marcador", String(pm.estado));
  const lat = await api("POST", clave, { accion: "latido", datos: { estado: "FFmpeg ok · 96 kbps" } });
  ok(lat.estado === 200, "API: latido del codificador");
  ok((await api("GET", "rdtvr_" + "0".repeat(64))).estado === 401, "API: clave inventada → 401");
  ok((await api("POST", clave, { accion: "configurar", datos: {} })).estado === 422, "API: acción inexistente → 422");
  await p.reload(); await p.waitForSelector(".rd-estado h2");
  ok(/Broadcast Studio avisó hace/.test(await p.locator(".rd-estado").innerText()), "El panel muestra el latido de Broadcast Studio");
  await abrirPlegado("Claves para RDTV Broadcast Studio");
  await esperar(800);
  await p.locator(".rd-claves li", { hasText: nombreClave }).locator("button", { hasText: "Revocar" }).click();
  await p.locator("dialog[open] button", { hasText: "Revocar" }).click();
  ok(await aviso(/Clave revocada/), "Revoca la clave desde el panel");
  ok((await api("POST", clave, { accion: "marcador", datos: { local: 9, visitante: 9 } })).estado === 401, "API: clave revocada → 401");

  /* 10. Vista previa y capturas */
  ok(await p.locator(".rd-previa iframe[src='/radio/']").count() === 1, "Vista previa de /radio/");
  await p.screenshot({ path: path.join(CAPTURAS, "panel-radio-computadora.png"), fullPage: true });

  /* 11. Celular: sin desbordes */
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload(); await p.waitForSelector(".rd-estado h2"); await esperar(800);
  const desborde = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(desborde <= 0, "Panel de radio en 390 px sin desborde", desborde + "px");
  await p.screenshot({ path: path.join(CAPTURAS, "panel-radio-celular.png"), fullPage: true });
  await p.setViewportSize({ width: 1366, height: 800 });

  /* 12. El resto del panel sigue funcionando */
  for (const s of ["inicio", "publicar", "coberturas", "noticias", "envivo", "agenda", "dias", "campeonatos", "categorias", "jornadas", "partidos", "cuenta"]) {
    await p.goto(BASE + "/admin/#/" + s);
    const bien = await p.waitForSelector(".principal h1, main h1", { timeout: 12000 }).then(() => true).catch(() => false);
    ok(bien, "Panel → #/" + s + " abre");
  }
  await p.goto(BASE + "/admin/#/inicio");
  ok(await p.locator(".accesos a[href='#/radio']").count() === 1, "Inicio del panel: acceso a «Radio en vivo»");

  /* 13. Apagar */
  await p.goto(BASE + "/admin/#/radio"); await p.waitForSelector(".rd-estado h2");
  await p.locator(".rd-estado button", { hasText: "Apagar la radio" }).click();
  await p.locator("dialog[open] button", { hasText: "Apagar" }).click();
  ok(await aviso(/Radio apagada/), "Apaga la radio (con confirmación)");
  ok(!(await enVivo()).radio.al_aire, "Web: deja de mostrar «en vivo»");
} catch (e) {
  fallas++; console.log("FALLA (excepción): " + e.message.split("\n")[0]);
  await p.screenshot({ path: path.join(CAPTURAS, "panel-radio-error.png"), fullPage: true }).catch(() => {});
}
ok(errores.length === 0, "Sin errores de JavaScript en el panel", errores.slice(0, 3).join(" | "));
await cerrar();
console.log(fallas ? `${fallas} fallas` : "todo bien");
process.exitCode = fallas ? 1 : 0;
