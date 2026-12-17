/* =========================================================
   /api/en-vivo — transmisión EN VIVO vigente (si hay) y estado de la
   radio (RedDeportiva Radio).
   Video: las reglas RLS solo devuelven transmisiones con en_vivo = true y
   sin hora de fin vencida.
   Radio: «al_aire» solo si el servidor de audio confirma que recibe audio
   (ver functions/_lib/radio.js).
   Radio y video son INDEPENDIENTES: se consultan en paralelo y una falla
   de la radio (servidor de audio caído o lento) nunca oculta el video.
   «Ver con video» se ofrece solo si hay una transmisión de video vigente.
   M10: el estado lo arma la base (public.en_vivo_publico) y el navegador lo
   lee DIRECTO de Supabase; esta Function queda como respaldo (si la consulta
   directa falla) y para quien no puede usarla. Una copia compartida se guarda
   8 s en Cloudflare. «ahora» (hora del servidor) se
   agrega en cada respuesta para sincronizar el marcador con el audio.
   ========================================================= */
import { configSupabase } from "../_lib/datos.js";
import { estadoRadio, estadoBase } from "../_lib/radio.js";

const SEGUNDOS = 5;            // navegador
const COMPARTIDO = 8;          // copia en Cloudflare

/* ID del video de un enlace de YouTube (watch?v=, youtu.be/, /live/, /embed/, /shorts/). */
function idYoutube(texto) {
  const valido = (id) => (/^[A-Za-z0-9_-]{11}$/.test(id || "") ? id : null);
  try {
    const u = new URL(String(texto || "").trim());
    const host = u.hostname.replace(/^(www|m|music)\./, "");
    if (host === "youtu.be") return valido(u.pathname.slice(1).split("/")[0]);
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.searchParams.get("v")) return valido(u.searchParams.get("v"));
      const m = u.pathname.match(/^\/(?:live|shorts|embed|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch (_) { /* no es una URL */ }
  return null;
}

function json(cuerpo, segundos) {
  return new Response(JSON.stringify(cuerpo), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": segundos ? "public, max-age=" + segundos : "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export async function onRequestGet(ctx) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const clave = new Request(new URL(ctx.request.url).origin + "/__en-vivo-v2", { method: "GET" });
  if (cache) {
    try {
      const g = await cache.match(clave);
      if (g) return json(Object.assign(await g.json(), { ahora: new Date().toISOString() }), SEGUNDOS);
    } catch (_) { /* sin copia */ }
  }
  // M10: una sola consulta a la base arma todo (igual que lo que lee el navegador directamente)
  const base = await estadoBase(ctx);
  let cuerpo;
  if (base) cuerpo = { en_vivo: Array.isArray(base.en_vivo) ? base.en_vivo : [], radio: base.radio };
  else {
    const [video, radio] = await Promise.all([videoEnVivo(ctx), estadoRadio(ctx)]);
    // «Ver con video» solo con un video realmente en vivo (el enlace propio de la radio o el de la transmisión)
    if (radio && radio.habilitada) radio.video_url = video.length ? radio.video_url || video[0].url : null;
    cuerpo = { en_vivo: video, radio };
  }
  if (cache && ctx.waitUntil) {
    const r = new Response(JSON.stringify(cuerpo), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + COMPARTIDO } });
    ctx.waitUntil(cache.put(clave, r).catch(() => {}));
  }
  return json(Object.assign({}, cuerpo, { ahora: new Date().toISOString() }), SEGUNDOS);
}

async function videoEnVivo(ctx) {
  try {
    const cfg = configSupabase(ctx.env);
    if (!cfg) return [];
    const h = { apikey: cfg.clave, Accept: "application/json", "Accept-Profile": "public" };
    if (cfg.clave.startsWith("eyJ")) h.Authorization = "Bearer " + cfg.clave;
    const r = await fetch(cfg.url + "/rest/v1/transmisiones?select=titulo,youtube_url,termina_en&limit=3", { headers: h });
    if (!r.ok) throw new Error("Supabase respondió " + r.status);
    const filas = await r.json();
    const ahora = Date.now();
    const vigentes = filas
      .filter((t) => /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(t.youtube_url))
      .filter((t) => !t.termina_en || Date.parse(t.termina_en) > ahora)
      .map((t) => ({ titulo: t.titulo, url: t.youtube_url, id: idYoutube(t.youtube_url) }));
    return vigentes;
  } catch (error) {
    console.error("en-vivo:", error.message);
    return []; // si falla, la web sigue normal sin aviso
  }
}
