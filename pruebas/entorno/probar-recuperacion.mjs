// Prueba de punta a punta de «¿Olvidaste tu contraseña?» contra el proyecto de PRUEBAS.
// Cuenta: la guardada como RDTV-pruebas-recuperacion (un correo real de pruebas).
// El enlace del correo NUNCA va en la línea de comandos ni en el repositorio: se lee de
// un archivo privado (%LOCALAPPDATA%\RedDeportivaTV-dev\privado\enlace-recuperacion.txt)
// y el archivo se borra apenas se lee.
//
//   node probar-recuperacion.mjs pedir [--movil]       pide el enlace (y compara con un correo inexistente)
//   node probar-recuperacion.mjs abrir [--movil]       abre el enlace y hace todas las comprobaciones
//   node probar-recuperacion.mjs vencido [--movil]     el enlace ya no sirve (vencido o reemplazado)
// MOTOR=edge|webkit elige el navegador (WebKit = Safari/iPhone).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { abrir, BASE } from "./navegador.mjs";
import { leerSecreto, guardarSecreto, sinProduccion, URL_PRUEBAS, CLAVE_PUBLICA_PRUEBAS, CARPETA_PRIVADA } from "./proyecto.mjs";

const MODO = process.argv[2];
const movil = process.argv.includes("--movil");
const SECRETO = "RDTV-pruebas-recuperacion";
const ARCHIVO_ENLACE = path.join(CARPETA_PRIVADA, "enlace-recuperacion.txt");
const cuenta = leerSecreto(SECRETO);
if (!cuenta) throw new Error("Falta la cuenta de prueba de recuperación.");
sinProduccion(cuenta.usuario);

const resultados = [];
const ok = (nombre, cond, extra = "") => { resultados.push(cond); console.log((cond ? "  OK  " : "  MAL ") + nombre + (extra ? " — " + extra : "")); };
const terminar = () => { const m = resultados.filter((r) => !r).length; console.log("\n" + (m ? m + " con problemas." : "Todo bien.")); process.exit(m ? 1 : 0); };

function leerEnlace() {
  const e = fs.readFileSync(ARCHIVO_ENLACE, "utf8").trim();
  fs.rmSync(ARCHIVO_ENLACE, { force: true });
  const u = new URL(e);
  if (!u.hostname.startsWith("czblgqmcahjnbxbcgwke.")) throw new Error("El enlace no es del proyecto de pruebas.");
  sinProduccion(e);
  return e;
}
const amr = (token) => { try { return (JSON.parse(Buffer.from(token.split(".")[1], "base64url")).amr || []).map((m) => m.method); } catch { return []; } };
const sesionDe = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("rdtv-admin") || "null"));
const api = (ruta, token, opciones = {}) => fetch(URL_PRUEBAS + ruta, {
  ...opciones, headers: { apikey: CLAVE_PUBLICA_PRUEBAS, Authorization: "Bearer " + token, "Content-Type": "application/json", ...(opciones.headers || {}) }
});

async function entrar(p, clave) {
  await p.goto(BASE + "/admin/");
  await p.waitForSelector("#loginCorreo:visible");
  await p.fill("#loginCorreo", cuenta.usuario);
  await p.fill("#loginClave", clave);
  await p.click("#loginBoton");
  return p.waitForSelector("#salir:visible, #loginMensaje:not(:empty)", { timeout: 20000 }).then(async () =>
    (await p.locator("#salir").isVisible()) ? "panel" : await p.textContent("#loginMensaje"));
}

if (MODO === "pedir") {
  const s = await abrir({ movil });
  const p = await s.contexto.newPage();
  const pedir = async (correo) => {
    await p.goto("about:blank"); await p.goto(BASE + "/admin/");
    await p.click("#olvideBoton");
    await p.fill("#recuperarCorreo", correo);
    await p.click("#recuperarBoton");
    await p.waitForFunction(() => document.getElementById("recuperarMensaje").textContent.length > 10, null, { timeout: 20000 });
    return p.textContent("#recuperarMensaje");
  };
  const real = await pedir(cuenta.usuario);
  ok("pedido enviado para la cuenta de prueba", /Listo\./.test(real), real.slice(0, 60));
  const inexistente = await pedir("nadie-" + Date.now() + "@reddeportivatv.test");
  ok("mismo mensaje si la cuenta no existe (no revela nada)", inexistente === real);
  ok("sin pedidos bloqueados", s.avisos.length === 0, s.avisos.join(" | "));
  await s.cerrar();
  terminar();
}

if (MODO === "abrir") {
  const enlace = leerEnlace();
  const anterior = cuenta.clave;

  // 1) Otro aparato (computadora) con sesión abierta ANTES del cambio
  const pc = await abrir({ movil: false });
  const pcPag = await pc.contexto.newPage();
  ok("antes: entra con la contraseña actual (otro aparato)", (await entrar(pcPag, anterior)) === "panel");
  const viejaSesion = await sesionDe(pcPag);

  // 2) El enlace se abre en el aparato elegido (por omisión otro distinto al que lo pidió)
  const tel = await abrir({ movil });
  const t = await tel.contexto.newPage();
  const errores = [];
  t.on("pageerror", (e) => errores.push(e.message));
  await t.goto(enlace);
  await t.waitForSelector("#nuevaClave:not([hidden]), #login:not([hidden])", { timeout: 30000 });
  ok("el enlace abre «Elegí tu contraseña nueva»", await t.locator("#nuevaClave").isVisible());
  ok("el enlace no queda en la barra de direcciones", !/access_token|refresh_token/.test(t.url()));
  const rec = await sesionDe(t);
  ok("sesión de recuperación (método «recovery», sin contraseña)", rec && !amr(rec.access_token).includes("password"), amr(rec?.access_token || "").join(","));

  // 3) Permisos REALES del servidor con la sesión de recuperación (sin pasar por el panel)
  const borradoresAdmin = await (await api("/rest/v1/noticias?select=id&estado=eq.borrador", viejaSesion.access_token)).json();
  const borradoresRec = await (await api("/rest/v1/noticias?select=id&estado=eq.borrador", rec.access_token)).json();
  ok("API: la recuperación NO lee borradores", Array.isArray(borradoresRec) && borradoresRec.length === 0,
    "admin con contraseña ve " + (Array.isArray(borradoresAdmin) ? borradoresAdmin.length : "?") + ", recuperación ve " + (Array.isArray(borradoresRec) ? borradoresRec.length : JSON.stringify(borradoresRec).slice(0, 80)));
  const crear = await api("/rest/v1/campeonatos", rec.access_token, { method: "POST", body: JSON.stringify({ nombre: "zz no debe existir", slug: "zz-no-debe-existir-" + Date.now() }) });
  ok("API: la recuperación NO puede crear contenido", crear.status === 401 || crear.status === 403, "respuesta " + crear.status);
  // Subida de una «foto» válida (tipo y ruta correctos): solo debe frenarla el permiso
  const rutaFoto = "noticias/" + crypto.randomUUID() + "/zz-prueba-recuperacion.jpg";
  const subirCon = (token) => fetch(URL_PRUEBAS + "/storage/v1/object/fotos-borradores/" + rutaFoto, {
    method: "POST", headers: { apikey: CLAVE_PUBLICA_PRUEBAS, Authorization: "Bearer " + token, "Content-Type": "image/jpeg" },
    body: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]) });
  const subir = await subirCon(rec.access_token);
  const motivo = await subir.text();
  ok("API: la recuperación NO puede subir fotos (frenada por permisos)", subir.status >= 400 && /row-level security|Unauthorized|403/i.test(motivo), "respuesta " + subir.status + " " + motivo.slice(0, 70));
  const control = await subirCon(viejaSesion.access_token);
  ok("control: la misma subida con contraseña sí funciona", control.ok, "respuesta " + control.status);
  if (control.ok) await fetch(URL_PRUEBAS + "/storage/v1/object/fotos-borradores/" + rutaFoto, {
    method: "DELETE", headers: { apikey: CLAVE_PUBLICA_PRUEBAS, Authorization: "Bearer " + viejaSesion.access_token } });
  const rpc = await api("/rest/v1/rpc/es_admin", rec.access_token, { method: "POST", body: "{}" });
  ok("API: no hay atajo a la función de permisos", rpc.status >= 400, "respuesta " + rpc.status);

  // 4) Otra pestaña del mismo aparato tampoco abre el panel
  const t2 = await tel.contexto.newPage();
  await t2.goto(BASE + "/admin/#/inicio");
  await t2.waitForSelector("#nuevaClave:not([hidden]), #panel:not([hidden]), #login:not([hidden])", { timeout: 20000 });
  ok("otra pestaña con la sesión de recuperación: no abre el panel", await t2.locator("#nuevaClave").isVisible());
  await t2.close();

  // 5) Elegir la contraseña nueva
  const nueva = crypto.randomBytes(15).toString("base64url") + "aA1!";
  await t.fill("#nuevaClave1", nueva);
  await t.fill("#nuevaClave2", nueva + "x");
  await t.click("#nuevaClaveBoton");
  ok("avisa si las dos contraseñas no coinciden", /no coinciden/.test(await t.textContent("#nuevaClaveMensaje")));
  await t.fill("#nuevaClave2", nueva);
  await t.click("#nuevaClaveBoton");
  await t.waitForSelector("#salir:visible, #loginMensaje:not(:empty)", { timeout: 30000 }).catch(() => {});
  const entro = await t.locator("#salir").isVisible();
  if (entro) guardarSecreto(SECRETO, cuenta.usuario, nueva);
  else console.log("  (aviso) mensaje:", await t.textContent("#loginMensaje").catch(() => ""));
  ok("después de guardar entra al panel", entro);
  const nuevaSesion = await sesionDe(t);
  ok("la sesión nueva es con contraseña", nuevaSesion && amr(nuevaSesion.access_token).includes("password"), amr(nuevaSesion?.access_token || "").join(","));
  const borradoresNueva = await (await api("/rest/v1/noticias?select=id&estado=eq.borrador", nuevaSesion.access_token)).json();
  ok("con la sesión nueva vuelve a tener permisos", Array.isArray(borradoresNueva) && borradoresNueva.length === (Array.isArray(borradoresAdmin) ? borradoresAdmin.length : -1));
  ok("sin errores de JavaScript", errores.length === 0, errores.slice(0, 2).join(" | "));

  // 6) El otro aparato: la renovación queda cortada; el acceso ya emitido dura hasta vencer
  const renovar = await fetch(URL_PRUEBAS + "/auth/v1/token?grant_type=refresh_token", {
    method: "POST", headers: { apikey: CLAVE_PUBLICA_PRUEBAS, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: viejaSesion.refresh_token }) });
  ok("otro aparato: ya no puede renovar su sesión", renovar.status >= 400, "respuesta " + renovar.status);
  const exp = JSON.parse(Buffer.from(viejaSesion.access_token.split(".")[1], "base64url")).exp;
  const sigue = await api("/rest/v1/noticias?select=id&estado=eq.borrador", viejaSesion.access_token);
  console.log("  INFO otro aparato: su acceso ya emitido " + (sigue.ok ? "SIGUE funcionando" : "ya no funciona") +
    " hasta que vence (en " + Math.round((exp * 1000 - Date.now()) / 60000) + " minutos). Así funciona Supabase: no es instantáneo.");

  // 7) Contraseña vieja rechazada, nueva aceptada, enlace reutilizado rechazado
  const otro = await abrir({ movil: !movil });
  const o = await otro.contexto.newPage();
  const conVieja = await entrar(o, anterior);
  ok("la contraseña anterior ya no sirve", conVieja !== "panel", conVieja);
  ok("con la nueva entra", (await entrar(o, nueva)) === "panel");
  const r = await abrir({ movil });
  const rp = await r.contexto.newPage();
  await rp.goto(enlace);
  await rp.waitForSelector("#login:not([hidden]), #nuevaClave:not([hidden])", { timeout: 30000 });
  ok("el mismo enlace usado dos veces no sirve", await rp.locator("#login").isVisible() && /venció o ya se usó/.test(await rp.textContent("#loginMensaje")));
  for (const x of [pc, tel, otro, r]) await x.cerrar();
  terminar();
}

if (MODO === "vencido") {
  const enlace = leerEnlace();
  const s = await abrir({ movil });
  const p = await s.contexto.newPage();
  await p.goto(enlace);
  await p.waitForSelector("#login:not([hidden]), #nuevaClave:not([hidden])", { timeout: 30000 });
  ok("enlace vencido/reemplazado: no deja cambiar la contraseña", await p.locator("#login").isVisible());
  ok("explica qué hacer", /venció o ya se usó/.test(await p.textContent("#loginMensaje")), await p.textContent("#loginMensaje"));
  await s.cerrar();
  terminar();
}

// «Salir» cuando la sesión ya se cerró desde otro aparato (o al recuperar la contraseña allá)
if (MODO === "salir") {
  const { conectar } = await import("./ejecutar-sql.mjs");
  const s = await abrir({ movil });
  const p = await s.contexto.newPage();
  ok("entra con la contraseña de prueba", (await entrar(p, cuenta.clave)) === "panel");
  const c = await conectar();
  await c.query("delete from auth.sessions where user_id = (select id from auth.users where email = $1)", [cuenta.usuario]);
  await c.end();
  await p.click("#salir");
  await p.waitForSelector("#login:not([hidden])", { timeout: 15000 }).catch(() => {});
  ok("«Salir» funciona aunque la sesión ya estaba cerrada en el servidor", await p.locator("#login").isVisible());
  await p.reload();
  await p.waitForSelector("#login:not([hidden]), #panel:not([hidden])", { timeout: 15000 });
  ok("al recargar sigue afuera", await p.locator("#login").isVisible());
  await s.cerrar();
  terminar();
}

console.log("Uso: node probar-recuperacion.mjs pedir|abrir|vencido|salir [--movil]");
