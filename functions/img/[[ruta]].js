/* =========================================================
   /img/<ruta> — fotos PÚBLICAS servidas a través de Cloudflare.

   Para qué: cada visita ya no descarga la foto desde Supabase (cuota de
   «Cached Egress» del plan gratuito); Cloudflare guarda una copia.

   Seguridad:
   - Solo lee del bucket público «fotos-publicas». Ahí están únicamente las
     fotos de coberturas y noticias PUBLICADAS: los borradores viven en
     «fotos-borradores» y los originales en «fotos-originales», que esta
     función nunca toca. No usa ninguna clave: pide lo mismo que cualquier
     navegador podría pedirle a Supabase.
   - Solo acepta rutas con la forma exacta que genera el panel
     (albumes|noticias/<uuid>/<nombre>.jpg|png|webp).
   - Radio (escudos y logos de patrocinadores): /img/radio/<carpeta>/<uuid>.ext
     sale del bucket público «radio-medios» (solo los admins suben ahí).

   Fotos despublicadas o borradas: la copia guardada se vuelve a verificar
   con Supabase cada FRESCO segundos mediante una consulta condicional
   (If-None-Match → «304 sin cambios», casi sin consumo). Si Supabase
   responde que ya no existe, se borra la copia y se responde 404. Así una
   foto retirada deja de verse como máximo en FRESCO segundos (más lo que
   el navegador del visitante la guarde: NAVEGADOR segundos).
   ========================================================= */
import { configSupabase, BUCKET_PUBLICO, RUTA_FOTO_RE as RUTA_RE } from "../_lib/datos.js";
const RUTA_RADIO_RE = /^radio\/(escudos|patrocinadores)\/[0-9a-f-]{36}\.(png|webp|jpg)$/;
const TIPOS = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const FRESCO = 300;          // cada cuánto se verifica con Supabase (s)
const NAVEGADOR = 300;       // cuánto la guarda el navegador del visitante (s)
const GUARDADO = 30 * 86400; // cuánto puede quedar la copia en Cloudflare (s), siempre verificada

function noEncontrada() {
  return new Response("No encontrada", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

function paraVisitante(cuerpo, tipo, etag) {
  const h = {
    "Content-Type": tipo,
    "Cache-Control": "public, max-age=" + NAVEGADOR,
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-site",
    "Content-Security-Policy": "default-src 'none'; sandbox"
  };
  if (etag) h.ETag = etag;
  return new Response(cuerpo, { status: 200, headers: h });
}

export async function onRequestGet(ctx) {
  const partes = [].concat(ctx.params.ruta || []);
  const ruta = partes.join("/");
  const deRadio = RUTA_RADIO_RE.test(ruta);
  if (!RUTA_RE.test(ruta) && !deRadio) return noEncontrada();
  let cfg;
  try { cfg = configSupabase(ctx.env); } catch (_) { cfg = null; }
  if (!cfg) return noEncontrada();

  const tipo = TIPOS[ruta.split(".").pop()];
  const origen = cfg.url + "/storage/v1/object/public/" + (deRadio ? "radio-medios/" + ruta.slice(6) : BUCKET_PUBLICO + "/" + ruta);
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const clave = new Request(new URL(ctx.request.url).origin + "/img/" + ruta, { method: "GET" });

  let guardada = null;
  try { guardada = cache ? await cache.match(clave) : null; } catch (_) { guardada = null; }
  const verificada = guardada ? Number(guardada.headers.get("X-RDTV-Verificada") || 0) : 0;
  const ahora = Math.floor(Date.now() / 1000);

  // Copia reciente: se entrega sin consultar a Supabase.
  if (guardada && ahora - verificada < FRESCO) {
    return paraVisitante(guardada.body, tipo, guardada.headers.get("ETag"));
  }

  const pedido = {};
  const etagGuardado = guardada && guardada.headers.get("ETag");
  if (etagGuardado) pedido["If-None-Match"] = etagGuardado;

  let r;
  try {
    r = await fetch(origen, { headers: pedido, cf: { cacheTtl: 0, cacheEverything: false } });
  } catch (_) {
    // Supabase no responde: se usa la copia (si la hay) sin dar más plazo.
    return guardada ? paraVisitante(guardada.body, tipo, etagGuardado) : new Response("No disponible", { status: 502, headers: { "Cache-Control": "no-store" } });
  }

  if (r.status === 304 && guardada) {
    const cuerpo = await guardada.arrayBuffer();
    const copia = new Response(cuerpo, { headers: guardada.headers });
    copia.headers.set("X-RDTV-Verificada", String(ahora));
    if (cache) ctx.waitUntil(cache.put(clave, copia).catch(() => {}));
    return paraVisitante(cuerpo, tipo, etagGuardado);
  }

  if (r.status === 200) {
    const recibido = (r.headers.get("Content-Type") || "").split(";")[0].trim();
    if (!/^image\/(jpeg|png|webp)$/.test(recibido)) return noEncontrada();
    const cuerpo = await r.arrayBuffer();
    const etag = r.headers.get("ETag");
    if (cache) {
      const h = { "Content-Type": recibido, "Cache-Control": "public, max-age=" + GUARDADO, "X-RDTV-Verificada": String(ahora) };
      if (etag) h.ETag = etag;
      ctx.waitUntil(cache.put(clave, new Response(cuerpo, { headers: h })).catch(() => {}));
    }
    return paraVisitante(cuerpo, recibido, etag);
  }

  // 400/404: la foto ya no es pública (despublicada o borrada). Fuera de la caché.
  if (r.status === 400 || r.status === 404) {
    if (cache && guardada) ctx.waitUntil(cache.delete(clave).catch(() => {}));
    return noEncontrada();
  }

  // Otro error de Supabase: copia guardada si la hay, sin extender su plazo.
  return guardada ? paraVisitante(guardada.body, tipo, etagGuardado) : new Response("No disponible", { status: 502, headers: { "Cache-Control": "no-store" } });
}
