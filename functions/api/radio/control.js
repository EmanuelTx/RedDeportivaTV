/* =========================================================
   /api/radio/control — API de control de RedDeportiva Radio
   (preparada para RDTV Broadcast Studio; ver docs/RADIO_API_BROADCAST_STUDIO.md).

   Autenticación: «Authorization: Bearer rdtvr_…» (clave creada en el panel,
   sección Radio en vivo → Broadcast Studio). La clave NO se guarda en
   Cloudflare ni en el código: la base solo conserva su huella SHA-256 y la
   valida public.radio_control() en Supabase.

   GET  /api/radio/control                    → estado (acción «estado»)
   POST /api/radio/control  {accion, datos, emisor?}
                                              → estado | partido | marcador | reloj | periodo |
                                                habilitar | calidad | latido | liberar
   emisor (M9, Broadcast Studio 1.12.1+): {id (uuid de la instalación), nombre, tomar?}.
   Una sola computadora controla la emisión: si otra la tiene → 409 {ocupada: true, por, desde,
   desplazada}. Claves: «rdtvr_» en producción y «rdtvp_» en pruebas (la base rechaza las del otro
   entorno).
   Es una API de servidor a servidor: no responde a otros sitios web
   (sin CORS) y nunca se guarda en caché.
   ========================================================= */
import { configSupabase, cabeceras } from "../../_lib/datos.js";

const ACCIONES = ["estado", "partido", "marcador", "reloj", "periodo", "habilitar", "calidad", "latido", "liberar"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_CUERPO = 4096;

function json(cuerpo, estado = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}

function claveDe(request) {
  const m = String(request.headers.get("Authorization") || "").match(/^Bearer\s+(rdtv[rp]_[0-9a-f]{64})$/);
  return m ? m[1] : null;
}

/* Emisor opcional (la base lo vuelve a validar). */
export function validarEmisor(emisor) {
  if (emisor === undefined || emisor === null) return null;
  if (typeof emisor !== "object" || Array.isArray(emisor)) return "«emisor» debe ser un objeto";
  if (!UUID.test(String(emisor.id || ""))) return "Identificador de la computadora inválido";
  if (emisor.nombre != null && (typeof emisor.nombre !== "string" || emisor.nombre.trim().length > 60)) return "Nombre de la computadora demasiado largo";
  if (emisor.tomar != null && typeof emisor.tomar !== "boolean") return "«tomar» debe ser true o false";
  return null;
}

/* Validación previa (la base vuelve a validar todo). */
export function validar(accion, datos) {
  if (!ACCIONES.includes(accion)) return "Acción desconocida";
  if (datos === null || typeof datos !== "object" || Array.isArray(datos)) return "«datos» debe ser un objeto";
  const entero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const textoOk = (v, max) => v === null || (typeof v === "string" && v.trim().length <= max);
  switch (accion) {
    case "partido":
      if ("partido_id" in datos && datos.partido_id !== null && !/^[0-9a-f-]{36}$/.test(String(datos.partido_id))) return "partido_id inválido";
      if (!textoOk(datos.local ?? null, 80) || !textoOk(datos.visitante ?? null, 80) || !textoOk(datos.titulo ?? null, 120)) return "Nombre demasiado largo";
      return null;
    case "marcador":
      if (datos.local === null && datos.visitante === null) return null;
      return entero(datos.local, 0, 99) && entero(datos.visitante, 0, 99) ? null : "Marcador inválido (0 a 99)";
    case "reloj":
      if (!["iniciar", "pausar", "fijar", "ocultar"].includes(datos.accion)) return "Acción de reloj inválida";
      if (datos.accion === "fijar" && !entero(datos.segundos, 0, 36000)) return "Segundos inválidos";
      return textoOk(datos.periodo ?? null, 24) ? null : "Período demasiado largo";
    case "periodo":
      return textoOk(datos.periodo ?? null, 24) ? null : "Período demasiado largo";
    case "habilitar":
      return typeof datos.habilitada === "boolean" ? null : "«habilitada» debe ser true o false";
    case "calidad":
      return [64, 96, 128].includes(datos.kbps) ? null : "Calidad inválida (64, 96 o 128)";
    case "latido":
      return textoOk(datos.estado ?? null, 200) ? null : "Estado demasiado largo";
    default:
      return null;
  }
}

async function ejecutar(ctx, clave, accion, datos, emisor = null) {
  let cfg;
  try { cfg = configSupabase(ctx.env); } catch (_) { cfg = null; }
  if (!cfg) return json({ error: "Servicio no configurado" }, 503);
  const r = await fetch(cfg.url + "/rest/v1/rpc/radio_control", {
    method: "POST",
    headers: Object.assign({ "Content-Type": "application/json" }, cabeceras(cfg.clave)),
    body: JSON.stringify(emisor ? { p_clave: clave, p_accion: accion, p_datos: datos, p_emisor: { id: emisor.id, nombre: emisor.nombre ?? null, tomar: emisor.tomar === true } }
                                : { p_clave: clave, p_accion: accion, p_datos: datos })
  });
  const cuerpo = await r.json().catch(() => null);
  if (r.ok) return json({ ok: true, estado: cuerpo });
  const codigo = cuerpo && cuerpo.code;
  if (codigo === "28000") {
    // Clave de otro entorno: se dice cuál (no revela nada: el prefijo lo trae el propio pedido).
    if (cuerpo && cuerpo.hint === "entorno") return json({ error: cuerpo.message, entorno_distinto: true }, 401);
    return json({ error: "Clave inválida o revocada" }, 401);
  }
  if (codigo === "RD409") {
    let d = {};
    try { d = JSON.parse(cuerpo.details || "{}"); } catch (_) { d = {}; }
    return json({ error: "Otra computadora controla la emisión", ocupada: true, por: d.por ?? null, desde: d.desde ?? null, desplazada: d.desplazada === true }, 409);
  }
  if (codigo === "22023" || codigo === "23514" || codigo === "23503" || codigo === "22P02") return json({ error: (cuerpo && cuerpo.message) || "Datos inválidos" }, 422);
  console.error("radio/control:", r.status, codigo);
  return json({ error: "No se pudo aplicar el cambio" }, 502);
}

export async function onRequestGet(ctx) {
  const clave = claveDe(ctx.request);
  if (!clave) return json({ error: "Falta la clave (Authorization: Bearer rdtvr_… o rdtvp_…)" }, 401);
  return ejecutar(ctx, clave, "estado", {});
}

export async function onRequestPost(ctx) {
  const clave = claveDe(ctx.request);
  if (!clave) return json({ error: "Falta la clave (Authorization: Bearer rdtvr_… o rdtvp_…)" }, 401);
  if (!/^application\/json\b/i.test(ctx.request.headers.get("Content-Type") || "")) return json({ error: "Se espera JSON" }, 415);
  const texto = await ctx.request.text();
  if (texto.length > MAX_CUERPO) return json({ error: "Cuerpo demasiado grande" }, 413);
  let pedido;
  try { pedido = JSON.parse(texto); } catch (_) { return json({ error: "JSON inválido" }, 400); }
  const accion = pedido && pedido.accion;
  const datos = (pedido && pedido.datos) || {};
  const problema = validar(accion, datos) || validarEmisor(pedido.emisor);
  if (problema) return json({ error: problema }, 422);
  return ejecutar(ctx, clave, accion, datos, pedido.emisor || null);
}

export function onRequest() {
  return json({ error: "Método no permitido" }, 405);
}
