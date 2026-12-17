/* =========================================================
   RedDeportiva Radio — estado real de la emisión (servidor).

   Junta dos cosas:
   1) public.radio_publica() en Supabase: partido, marcador, reloj, enlace
      al video, patrocinadores (lo que se configura en el panel o, en el
      futuro, desde Broadcast Studio);
   2) el estado REAL del servidor de audio (Icecast, status-json.xsl): si
      está recibiendo audio en el montaje configurado y cuántos oyentes hay.

   «Al aire» solo si la radio está habilitada Y el servidor confirma que
   recibe audio. Si el servidor no responde, NO se muestra «en vivo»
   (nunca un indicador falso ni un reproductor roto).

   No usa ninguna clave secreta: la configuración es pública por diseño y
   el estado de Icecast también lo es.
   ========================================================= */
import { configSupabase, rpc } from "./datos.js";

const ESPERA_ICECAST_MS = 2000;   // si Icecast no contesta, la radio cuenta como «fuera del aire» (el video sigue igual)
const RUTA_MEDIO_RE = /^(escudos|patrocinadores)\/[0-9a-f-]{36}\.(png|webp|jpg)$/;

const medio = (ruta) => (ruta && RUTA_MEDIO_RE.test(ruta) ? "/img/radio/" + ruta : null);
const texto = (v, max = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const httpsOk = (u) => (typeof u === "string" && /^https:\/\//.test(u) ? u : null);

/* Lee el JSON de Icecast 2.4: «source» puede ser un objeto o una lista. */
export function leerIcecast(json, montaje) {
  const s = json && json.icestats && json.icestats.source;
  const lista = Array.isArray(s) ? s : s ? [s] : [];
  const f = lista.find((x) => x && typeof x.listenurl === "string" && x.listenurl.endsWith(montaje));
  if (!f) return { recibe: false, oyentes: 0, inicio: null };
  const n = Number(f.listeners);
  return { recibe: true, oyentes: Number.isFinite(n) && n >= 0 ? n : 0, inicio: f.stream_start_iso8601 || null };
}

async function consultarIcecast(url, montaje) {
  const control = new AbortController();
  const t = setTimeout(() => control.abort(), ESPERA_ICECAST_MS);
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: control.signal, cf: { cacheTtl: 0 } });
    if (!r.ok) return { conexion: "error", recibe: false, oyentes: 0, inicio: null };
    return { conexion: "ok", ...leerIcecast(await r.json(), montaje) };
  } catch (_) {
    return { conexion: "error", recibe: false, oyentes: 0, inicio: null };
  } finally {
    clearTimeout(t);
  }
}

/* M10 · Estado completo calculado en la base (public.en_vivo_publico): video vigente + radio, con
   «al aire» confirmado por el sondeo de la base (cada 10 s) o por Broadcast Studio. Es la misma
   respuesta que lee el navegador directamente. null si la base todavía no tiene M10 o falla. */
export async function estadoBase(ctx) {
  try {
    const cfg = configSupabase(ctx.env);
    if (!cfg) return null;
    const d = await rpc(cfg, "en_vivo_publico", {});
    return d && typeof d === "object" && d.radio ? d : null;
  } catch (_) { return null; }
}

/* Estado completo para la web. Nunca lanza: ante cualquier problema, «sin emisión». */
export async function estadoRadio(ctx) {
  const base = await estadoBase(ctx);
  if (base) return base.radio;
  return estadoRadioAnterior(ctx);
}

/* Cálculo anterior (antes de M10): consulta Icecast desde Cloudflare. Queda como respaldo. */
async function estadoRadioAnterior(ctx) {
  const apagada = (motivo) => ({ habilitada: false, al_aire: false, motivo });
  let cfg;
  try { cfg = configSupabase(ctx.env); } catch (_) { cfg = null; }
  if (!cfg) return apagada("sin-configurar");
  let d;
  try { d = await rpc(cfg, "radio_publica", {}); } catch (_) { return apagada("sin-datos"); }
  if (!d || !d.habilitada || !d.audio_url) return apagada("desactivada");

  const servidor = d.estado_url
    ? await consultarIcecast(d.estado_url, d.montaje || "/vivo")
    : { conexion: "sin-estado", recibe: false, oyentes: 0, inicio: null };

  const marcador = Array.isArray(d.marcador) && d.marcador.length === 2 && d.marcador.every((n) => Number.isInteger(n)) ? d.marcador : null;
  const reloj = d.reloj && Number.isInteger(d.reloj.segundos) ? { segundos: d.reloj.segundos, desde: d.reloj.desde || null } : null;
  const par = (m) => (Array.isArray(m) && m.length === 2 && m.every((n) => Number.isInteger(n)) ? m : null);
  // Cambio de marcador todavía «en camino» por el atraso del audio (ver js/radio.js → marcadorVisible)
  const cambio = d.cambio && typeof d.cambio.en === "string" ? { en: d.cambio.en, previo: par(d.cambio.previo) } : null;
  const retraso = Number.isInteger(d.retraso) && d.retraso >= 0 && d.retraso <= 60 ? d.retraso : 0;
  return {
    habilitada: true,
    al_aire: servidor.recibe,                 // la única fuente de verdad del «EN VIVO»
    servidor: servidor.conexion,              // ok | error | sin-estado
    audio_url: d.audio_url,
    calidad_kbps: [64, 96, 128].includes(d.calidad_kbps) ? d.calidad_kbps : 96,
    inicio: servidor.inicio,
    oyentes: servidor.oyentes,
    titulo: texto(d.titulo),
    campeonato: texto(d.campeonato),
    categoria: texto(d.categoria, 80),
    jornada: texto(d.jornada, 60),
    local: texto(d.local, 80),
    visitante: texto(d.visitante, 80),
    escudo_local: medio(d.escudo_local),
    escudo_visitante: medio(d.escudo_visitante),
    marcador,
    cambio,
    retraso,
    periodo: texto(d.periodo, 24),
    reloj,
    video_url: httpsOk(d.video_url),     // /api/en-vivo lo deja solo si el video está en vivo
    patrocinadores: (Array.isArray(d.patrocinadores) ? d.patrocinadores : []).slice(0, 6).map((p) => ({
      nombre: texto(p.nombre, 80), logo: medio(p.logo), enlace: httpsOk(p.enlace), exclusivo: Boolean(p.exclusivo)
    })).filter((p) => p.nombre),
    actualizado_en: d.actualizado_en || null
  };
}
