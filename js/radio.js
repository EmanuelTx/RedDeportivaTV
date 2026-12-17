/* =========================================================
   RedDeportiva Radio — reproductor de audio en vivo (todas las páginas)

   Qué hace:
   · No descarga NADA de audio hasta que la persona toca «Escuchar».
   · Un único elemento <audio> para toda la visita: nunca dos conexiones.
   · Al pausar se corta la descarga (ahorro de datos real); al reanudar se
     vuelve al directo.
   · Reconexión automática con esperas crecientes (1, 2, 4, 8, 15, 30 s).
     Antes de reintentar consulta si la emisión sigue: si terminó, lo dice
     y deja de intentar (sin estados falsos).
   · Controles en la pantalla de bloqueo (Media Session API).
   · Navegación continua: mientras la radio está abierta, los enlaces del
     sitio cambian el contenido de la página sin recargarla, así el audio
     no se corta ni se duplica. Ante cualquier problema, navegación normal.
   · La animación de «onda» es decorativa y solo se mueve mientras suena:
     el audio NO pasa por Web Audio, porque en iPhone eso corta el sonido
     con la pantalla bloqueada.
   · Proveedor del audio: por defecto, NUESTRO reproductor (<audio> contra
     Icecast). Si la «dirección del audio» configurada en el panel tiene la
     forma https://www.caster.fm/reproductor/<token público>[/<canal>], se usa
     el reproductor oficial de Caster.fm (plan gratuito: solo se permite su
     reproductor incrustado). Todo lo demás —marcador, reloj, «al aire»,
     barra flotante, navegación continua, patrocinadores— sigue igual.
     Volver a nuestro reproductor = volver a cargar la dirección de Icecast.
   ========================================================= */

const API = "/api/en-vivo";
const SESION = "rdtv-radio";              // sessionStorage: la radio estaba abierta
const VOLUMEN = "rdtv-radio-volumen";     // localStorage
const ESPERAS = [1, 2, 4, 8, 15, 30];     // segundos entre reintentos
// Consultas de estado (marcador, reloj, fin de la emisión). Solo mientras el reproductor está abierto.
// Sonando y a la vista: cada 20 s; pantalla bloqueada, pausada o sin emisión: cada 60 s.
// El servidor comparte una misma respuesta entre todos los oyentes (8 s de caché en Cloudflare).
const SONDEO_VISIBLE = 20000;
const SONDEO_LENTO = 60000;
const GRACIA_CORTE = 60000;              // radio prendida pero sin audio: se insiste hasta 60 s (corte del codificador o del servidor)
const ESPERA_CORTE = 4;                   // … probando cada 4 s como máximo, para volver apenas regrese
const ESPERA_BUFFER = 12000;              // «cargando» por más de esto → reconectar
const SONDEO_PAGINA = 30000;              // página /radio/ a la vista sin escuchar: nota cuando empieza o termina la emisión
const SONDEO_EXTERNO = 15000;             // reproductor del proveedor abierto y a la vista: se nota antes un corte y su vuelta
const AVISO_VUELTA_MS = 180000;           // el aviso «se restableció» se retira solo a los 3 min (o al tocar el reproductor)
const TEXTO_VUELTA = "La transmisión se restableció. Si dejaste de escuchar, pulsá PLAY para continuar.";
const CSS = "/css/radio.css?v=2026-12-20";
// Reproductor externo (Caster.fm, plan gratuito). Los 3 enlaces son OBLIGATORIOS según Caster: sin ellos no carga.
const CASTER_JS = "https://cdn.cloud.caster.fm/widgets/embed.js";
const CASTER_RE = /^https:\/\/(?:www\.)?caster\.fm\/reproductor\/([A-Za-z0-9._~-]{4,120})(?:\/([A-Za-z0-9._~-]{1,60}))?\/?$/;

const st = {
  datos: null,          // último estado de /api/en-vivo → radio
  abierta: false,       // el reproductor está en pantalla
  expandida: false,
  fase: "detenida",     // detenida | conectando | sonando | pausada | reconectando | sin-red | terminada | bloqueada
  intento: 0,
  temporizador: null,
  sondeo: null,
  sondeoPagina: null,
  vigilante: null,
  reloj: null,
  sinEmisionDesde: 0,   // desde cuándo la radio está prendida pero sin audio (durante una reconexión)
  generacion: 0,        // invalida reintentos viejos
  desfase: 0,           // hora del servidor − hora del teléfono (ms)
  marcaTimer: null,     // repintado cuando vence el retraso del marcador
  // Reproductor externo: el servidor corta a los oyentes cuando la emisión se cae y el reproductor del
  // proveedor no siempre vuelve solo. Se detecta el corte (fuera del aire, o cambio de «inicio» de la
  // emisión) y, cuando vuelve, se muestra un aviso que no toca el reproductor ni el audio de nadie.
  vuelta: { inicio: null, corte: false, aviso: false, temporizador: null }
};
let audio = null;
let raiz = null;
let cssPromesa = null;

/* ---------------- utilidades ---------------- */
/* Qué reproductor corresponde a una dirección de audio: null = el nuestro. */
export function proveedorDe(url) {
  const m = typeof url === "string" ? CASTER_RE.exec(url) : null;
  return m ? { tipo: "caster", token: m[1], canal: m[2] || "" } : null;
}
const externo = () => proveedorDe(st.datos && st.datos.audio_url);
// El reproductor del proveedor ya está puesto (puede estar sonando): manda sobre datos viejos de la página.
const externoMontado = () => Boolean(raiz && raiz.querySelector('[data-rr="externo"] > *'));
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $$ = (sel) => [...document.querySelectorAll(sel)];
const iniciales = (n) => String(n || "?").split(/\s+/).filter((p) => p && !/^(club|cd|c\.d\.|fc|sc|de|del|la|el)$/i.test(p)).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
const megasPorHora = (kbps) => Math.round(kbps * 0.45);  // kbps × 3600 s / 8 / 1000

function guardarSesion() {
  try {
    if (st.abierta) sessionStorage.setItem(SESION, JSON.stringify({ t: Date.now() }));
    else sessionStorage.removeItem(SESION);
  } catch (_) { /* modo privado */ }
}

function cargarCss() {
  if (cssPromesa) return cssPromesa;
  if ([...document.styleSheets].some((s) => s.href && s.href.includes("/css/radio.css"))) return (cssPromesa = Promise.resolve());
  cssPromesa = new Promise((ok) => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = CSS; l.dataset.persistente = "";
    l.onload = l.onerror = () => ok();
    document.head.appendChild(l);
    setTimeout(ok, 3000);
  });
  return cssPromesa;
}

/* Estado DIRECTO desde Supabase (public.en_vivo_publico): no gasta el cupo diario de Functions de
   Cloudflare (100.000 por día para todo el sitio), así muchos oyentes no pueden dejar sin servicio
   al resto de la web. La URL del proyecto y la clave publicable son públicas por diseño (/api/config,
   se guardan 12 h). Si la consulta directa falla, se usa /api/en-vivo (misma respuesta) y se
   reintenta la directa a los 2 minutos. */
const CFG_PUBLICA = "rdtv-sb-publica";
let directoFallaHasta = 0;
async function configPublica() {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_PUBLICA) || "null");
    if (c && c.url && c.key && Date.now() - c.t < 12 * 3600 * 1000) return c;
  } catch (_) { /* sin copia */ }
  const r = await fetch("/api/config", { headers: { Accept: "application/json" } });
  const j = r.ok ? await r.json() : null;
  if (!j || !j.configurado || !/^https:\/\//.test(j.supabaseUrl || "") || !j.supabaseKey) throw new Error("sin configuración pública");
  const c = { url: j.supabaseUrl.replace(/\/$/, ""), key: j.supabaseKey, t: Date.now() };
  try { localStorage.setItem(CFG_PUBLICA, JSON.stringify(c)); } catch (_) { /* modo privado */ }
  return c;
}
async function estadoDirecto() {
  const c = await configPublica();
  const h = { apikey: c.key, Accept: "application/json", "Accept-Profile": "public" };
  if (c.key.startsWith("eyJ")) h.Authorization = "Bearer " + c.key;
  const control = new AbortController();
  const t = setTimeout(() => control.abort(), 8000);
  try {
    const r = await fetch(c.url + "/rest/v1/rpc/en_vivo_publico", { headers: h, cache: "no-store", signal: control.signal });
    if (!r.ok) throw new Error("directo " + r.status);
    const d = await r.json();
    if (!d || typeof d !== "object" || !("radio" in d)) throw new Error("respuesta inválida");
    return d;
  } finally { clearTimeout(t); }
}
async function estadoServidor() {
  const r = await fetch(API, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!r.ok) throw new Error("estado " + r.status);
  return r.json();
}
async function pedirEstado() {
  let d = null;
  if (Date.now() >= directoFallaHasta) {
    try { d = await estadoDirecto(); } catch (_) { directoFallaHasta = Date.now() + 120000; }
  }
  if (!d) d = await estadoServidor();
  if (d && d.ahora) st.desfase = Date.parse(d.ahora) - Date.now();
  // La portada (js/en-vivo.js) aprovecha esta misma respuesta en vez de consultar aparte
  try { document.dispatchEvent(new CustomEvent("rdtv:estado", { detail: d })); } catch (_) { /* nada */ }
  return d && d.radio ? d.radio : { habilitada: false, al_aire: false };
}
const ahoraServidor = () => Date.now() + st.desfase;

/* Marcador sincronizado con el audio: un cambio se muestra recién cuando, por el atraso del
   audio, el oyente ya lo escuchó en el relato (retraso configurable en el panel). */
function marcadorVisible(d) {
  if (!d) return null;
  if (d.cambio && d.cambio.en) {
    const vence = Date.parse(d.cambio.en) + (d.retraso || 0) * 1000;
    const falta = vence - ahoraServidor();
    if (falta > 0) {
      clearTimeout(st.marcaTimer);
      st.marcaTimer = setTimeout(pintar, Math.min(falta + 100, 61000));
      return d.cambio.previo || null;
    }
  }
  return d.marcador || null;
}

/* ---------------- íconos ---------------- */
const IC = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pausa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
  cerrar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  abrir: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
  bajar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  video: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg>',
  compartir: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  volumen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  hoja: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19c0-8 6-13 14-14-1 8-6 14-14 14zM5 19l7-7"/></svg>'
};

/* ---------------- plantillas ---------------- */
function onda(clase = "") {
  return `<span class="rr-onda ${clase}" aria-hidden="true">${"<i></i>".repeat(clase ? 9 : 5)}</span>`;
}

function escudo(lado) {
  return `<span class="rr-escudo" data-rr="escudo-${lado}"></span>`;
}

/* Reproductor completo (panel desplegado y página /radio/). Los datos se completan en pintar(). */
export function plantillaCompleta() {
  return `
  <div class="rr-full" data-rr-full>
    <div class="rr-full__cab">
      <span class="rr-placa" data-rr="placa">Radio</span>
      <span class="rr-conexion" data-rr="conexion" role="status" aria-live="polite"><i class="rr-punto" aria-hidden="true"></i><span>Comprobando…</span></span>
    </div>
    <p class="rr-torneo" data-rr="torneo"></p>
    <div class="rr-marcador" data-rr="marcador">
      <div class="rr-equipo">${escudo("local")}<span class="rr-equipo__nombre" data-rr="local"></span></div>
      <div class="rr-centro">
        <span class="rr-goles" data-rr="goles" aria-live="polite"></span>
        <span class="rr-tiempo" data-rr="tiempo"></span>
      </div>
      <div class="rr-equipo">${escudo("visitante")}<span class="rr-equipo__nombre" data-rr="visitante"></span></div>
    </div>
    <div class="rr-mando">
      <button class="rr-play rr-play--grande" type="button" data-rr-accion="alternar" aria-label="Escuchar">${IC.play}</button>
      ${onda("rr-onda--grande")}
      <label class="rr-volumen" data-rr="volumen-caja">
        ${IC.volumen}<span class="solo-lectores">Volumen</span>
        <input type="range" min="0" max="100" step="1" data-rr="volumen">
      </label>
      <p class="rr-volumen-aviso" data-rr="volumen-aviso" hidden>${IC.volumen}<span>Volumen con los botones del teléfono</span></p>
      <p class="rr-aviso-vuelta" data-rr="aviso-vuelta" role="status" hidden><span>${TEXTO_VUELTA}</span><button class="rr-aviso-vuelta__cerrar" type="button" data-rr-accion="cerrar-aviso" aria-label="Cerrar el aviso">${IC.cerrar}</button></p>
      <div class="rr-externo" data-rr="externo" hidden></div>
    </div>
    <p class="rr-ahorro" data-rr="ahorro">${IC.hoja}<span></span></p>
    <div class="rr-acciones">
      <a class="rr-boton rr-boton--video" data-rr="video" data-rr-accion="video" href="#" target="_blank" rel="noopener" hidden>${IC.video}<span>Ver con video</span></a>
      <button class="rr-boton" type="button" data-rr-accion="compartir">${IC.compartir}<span>Compartir</span></button>
    </div>
    <div class="rr-patro" data-rr="patrocinadores" hidden></div>
  </div>`;
}

function plantillaFlotante() {
  return `
  <div class="rr-mini" data-rr-mini>
    <button class="rr-mini__info" type="button" data-rr-accion="expandir" aria-expanded="false" aria-controls="rr-hoja">
      <span class="rr-mini__marca" data-rr="mini-marca" aria-hidden="true"></span>
      <span class="rr-mini__textos">
        <strong class="rr-mini__titulo" data-rr="mini-titulo">RedDeportiva Radio</strong>
        <span class="rr-mini__estado" data-rr="mini-estado"><i class="rr-punto" aria-hidden="true"></i><span>Comprobando…</span></span>
      </span>
    </button>
    ${onda()}
    <button class="rr-play" type="button" data-rr-accion="alternar" aria-label="Escuchar">${IC.play}</button>
    <button class="rr-icono" type="button" data-rr-accion="expandir" aria-label="Abrir el reproductor" data-rr="abrir">${IC.abrir}</button>
    <button class="rr-icono" type="button" data-rr-accion="cerrar" aria-label="Cerrar la radio">${IC.cerrar}</button>
  </div>
  <div class="rr-hoja" id="rr-hoja" role="dialog" aria-label="RedDeportiva Radio" hidden>
    <div class="rr-hoja__barra">
      <span class="rr-hoja__marca">RedDeportiva <b>Radio</b></span>
      <button class="rr-icono" type="button" data-rr-accion="contraer" aria-label="Minimizar el reproductor">${IC.bajar}</button>
    </div>
    ${plantillaCompleta()}
  </div>`;
}

/* ---------------- textos de estado ---------------- */
function textoFase() {
  const d = st.datos;
  switch (st.fase) {
    case "conectando": return "Conectando…";
    case "sonando": return "En vivo";
    case "pausada": return "En pausa · sin consumir datos";
    case "reconectando": return "Reconectando" + (st.intento > 1 ? " (intento " + st.intento + ")" : "") + "…";
    case "sin-red": return "Sin conexión a Internet · reintenta sola";
    case "terminada": return "La transmisión terminó";
    case "bloqueada": return "Tocá ▶ para escuchar";
    case "externo": return d && d.al_aire ? "Al aire · tocá ▶ en el reproductor" : "No estamos al aire";
    default:
      if (!d) return "Comprobando…";
      if (!d.habilitada || !d.al_aire) return "No estamos al aire";
      return "Al aire · tocá ▶ para escuchar";
  }
}

function claseFase() {
  if (st.fase === "sonando") return "vivo";
  if (["conectando", "reconectando"].includes(st.fase)) return "espera";
  if (["sin-red", "terminada"].includes(st.fase)) return "error";
  if (st.datos && st.datos.al_aire) return "aire";
  return "apagada";
}

function tiempoPartido(d) {
  if (!d || !d.reloj) return d && d.periodo ? d.periodo : "";
  let s = d.reloj.segundos || 0;
  // El reloj también va atrasado lo mismo que el audio
  if (d.reloj.desde) s += Math.max(0, Math.floor((ahoraServidor() - (d.retraso || 0) * 1000 - Date.parse(d.reloj.desde)) / 1000));
  s = Math.min(s, 36000);
  const mm = String(Math.floor(s / 60)).padStart(2, "0"), ss = String(s % 60).padStart(2, "0");
  return (d.periodo ? d.periodo + " · " : "") + mm + ":" + ss;
}

function tituloCorto(d) {
  if (!d) return "RedDeportiva Radio";
  if (d.local && d.visitante) {
    const m = marcadorVisible(d);
    return m ? `${d.local} ${m[0]}–${m[1]} ${d.visitante}` : `${d.local} vs ${d.visitante}`;
  }
  return d.titulo || d.campeonato || "RedDeportiva Radio";
}

/* ---------------- pintar ---------------- */
function poner(sel, fn) { $$('[data-rr="' + sel + '"]').forEach(fn); }

function pintarEscudo(el, nombre, ruta) {
  const actual = el.dataset.ruta || "";
  if (actual === (ruta || "") && el.dataset.nombre === (nombre || "")) return;
  el.dataset.ruta = ruta || ""; el.dataset.nombre = nombre || "";
  el.innerHTML = ruta
    ? `<img src="${esc(ruta)}" alt="" width="96" height="96" decoding="async">`
    : `<span class="rr-monograma">${esc(iniciales(nombre))}</span>`;
}

/* Página /radio/: el texto de arriba, la ayuda y el título de la pestaña siguen a la emisión, sin recargar. */
function pintarPagina() {
  const pagina = document.querySelector("[data-radio-pagina]");
  if (!pagina) return;
  const d = st.datos || {};
  const intro = document.querySelector("[data-radio-intro]");
  const texto = d.al_aire ? pagina.dataset.textoAire : pagina.dataset.textoFuera;
  if (intro && texto && intro.textContent !== texto) intro.textContent = texto;
  let ayuda = null;
  try { ayuda = JSON.parse(pagina.dataset.ayuda || "null"); } catch (_) { ayuda = null; }
  const tipo = externo() || externoMontado() ? "externo" : d.audio_url ? "propio" : "neutro";
  if (ayuda && ayuda[tipo]) {
    $$("[data-ayuda-item]").forEach((li) => { const t = ayuda[tipo][li.dataset.ayudaItem]; if (t && li.textContent !== t) li.textContent = t; });
  }
  const i = document.title.lastIndexOf(" | ");
  const sufijo = i >= 0 ? document.title.slice(i) : "";
  const partido = d.local && d.visitante ? d.local + " vs " + d.visitante : d.titulo || "";
  const titulo = (d.al_aire && partido ? "Escuchá en vivo: " + partido : "RedDeportiva Radio") + sufijo;
  if (document.title !== titulo) document.title = titulo;
}
function vigilarPagina() {
  clearTimeout(st.sondeoPagina);
  const vuelta = async () => {
    if (!document.querySelector("[data-radio-pagina]")) { st.sondeoPagina = null; return; }   // se navegó a otra página
    st.sondeoPagina = setTimeout(vuelta, document.hidden ? SONDEO_LENTO : SONDEO_PAGINA);
    if (st.abierta || document.hidden) return;   // con el reproductor abierto ya consulta iniciarSondeo()
    try { recibirEstado(await pedirEstado()); } catch (_) { /* se reintenta en la próxima vuelta */ }
  };
  st.sondeoPagina = setTimeout(vuelta, SONDEO_PAGINA);
}

function pintar() {
  pintarPagina();
  try { marcarEnVivo(st.datos); } catch (_) { /* nunca afecta al reproductor */ }
  const d = st.datos || {};
  const fase = claseFase();
  const sonando = st.fase === "sonando";
  const activa = ["sonando", "conectando", "reconectando", "sin-red"].includes(st.fase);
  const ext = externo();
  document.documentElement.dataset.radio = fase;
  if (ext || externoMontado()) document.documentElement.dataset.radioProveedor = ext ? ext.tipo : "externo"; else delete document.documentElement.dataset.radioProveedor;
  $$(".rr-onda").forEach((o) => o.classList.toggle("rr-onda--activa", sonando));
  $$("[data-rr-accion='alternar']").forEach((b) => {
    if (ext) {   // con reproductor externo, nuestro ▶ abre el panel donde está el reproductor del proveedor
      b.innerHTML = IC.play;
      b.setAttribute("aria-label", "Abrir el reproductor de la radio");
      b.disabled = !d.al_aire && st.fase !== "externo";
      return;
    }
    b.innerHTML = activa ? IC.pausa : IC.play;
    b.setAttribute("aria-label", activa ? "Pausar la radio" : "Escuchar la radio en vivo");
    b.disabled = !activa && !(d.al_aire || st.fase === "bloqueada" || st.fase === "pausada");
  });
  poner("placa", (el) => {
    el.textContent = d.al_aire ? "En vivo" : "Fuera del aire";
    el.classList.toggle("rr-placa--off", !d.al_aire);
  });
  const txt = textoFase();
  poner("conexion", (el) => { el.dataset.fase = fase; el.lastElementChild.textContent = txt; });
  poner("mini-estado", (el) => {
    el.dataset.fase = fase;
    const t = tiempoPartido(d);
    // Corto a propósito: en un celular de 390 px la línea entra entera (la frase completa está en el panel).
    el.lastElementChild.textContent = st.vuelta.aviso ? "Volvió · tocá PLAY" : st.fase === "sonando" && t ? "En vivo · " + t : txt;
    el.title = st.vuelta.aviso ? TEXTO_VUELTA : "";
  });
  poner("mini-titulo", (el) => { el.textContent = tituloCorto(d); });
  poner("mini-marca", (el) => {
    el.innerHTML = d.escudo_local ? `<img src="${esc(d.escudo_local)}" alt="" width="40" height="40">` : '<span class="rr-mini__logo">RD</span>';
  });
  poner("torneo", (el) => { el.textContent = [d.campeonato || d.titulo, d.categoria, d.jornada].filter(Boolean).join(" · ") || "RedDeportiva Radio"; });
  const hayEquipos = Boolean(d.local && d.visitante);
  poner("marcador", (el) => { el.hidden = !hayEquipos; });
  poner("local", (el) => { el.textContent = d.local || ""; });
  poner("visitante", (el) => { el.textContent = d.visitante || ""; });
  poner("escudo-local", (el) => pintarEscudo(el, d.local, d.escudo_local));
  poner("escudo-visitante", (el) => pintarEscudo(el, d.visitante, d.escudo_visitante));
  const m = marcadorVisible(d);
  poner("goles", (el) => {
    el.innerHTML = m ? `<b>${esc(m[0])}</b><i>–</i><b>${esc(m[1])}</b>` : '<span class="rr-vs">vs</span>';
    el.setAttribute("aria-label", m ? `${d.local} ${m[0]}, ${d.visitante} ${m[1]}` : "Sin marcador");
  });
  poner("tiempo", (el) => { el.textContent = tiempoPartido(d); el.hidden = !el.textContent; });
  poner("ahorro", (el) => {
    const k = d.calidad_kbps || 96;
    el.lastElementChild.textContent = `Solo audio · ${k} kbps · ≈${megasPorHora(k)} MB por hora`;
  });
  poner("video", (el) => {
    if (d.video_url) { el.href = d.video_url; el.hidden = false; } else el.hidden = true;
  });
  poner("patrocinadores", (el) => {
    const lista = d.patrocinadores || [];
    el.hidden = !lista.length;
    const firma = JSON.stringify(lista);
    if (el.dataset.firma === firma) return;
    el.dataset.firma = firma;
    el.innerHTML = lista.length ? `<span class="rr-patro__titulo">${lista.length === 1 && lista[0].exclusivo ? "Presentado por" : "Con el apoyo de"}</span>
      <ul>${lista.map((p) => {
        const cont = p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.nombre)}" loading="lazy" decoding="async" height="36">` : `<span>${esc(p.nombre)}</span>`;
        return `<li>${p.enlace ? `<a href="${esc(p.enlace)}" target="_blank" rel="sponsored noopener">${cont}</a>` : cont}</li>`;
      }).join("")}</ul>` : "";
  });
  poner("volumen-caja", (el) => { el.hidden = Boolean(ext) || !volumenControlable(); });
  poner("volumen-aviso", (el) => { el.hidden = Boolean(ext) || !esIOS(); });
  poner("externo", (el) => { el.hidden = !raiz || !raiz.contains(el) || !(ext || el.firstElementChild); });
  poner("aviso-vuelta", (el) => { el.hidden = !st.vuelta.aviso || !raiz || !raiz.contains(el); });
  if (st.vuelta.aviso) document.documentElement.dataset.radioAviso = "vuelta"; else delete document.documentElement.dataset.radioAviso;
  if (raiz) ajustarVisibilidadFlotante();
  poner("volumen", (el) => { if (audio && document.activeElement !== el) el.value = Math.round(audio.volume * 100); });
  actualizarSesionMedia();
}

/* ---------------- audio ---------------- */
/* iPhone/iPad: el volumen de la página NO se puede cambiar (Safari ignora audio.volume aunque al leerlo
   devuelva el valor puesto), así que la comprobación por lectura no sirve ahí: se detecta el sistema.
   iPadOS se presenta como Mac, pero con pantalla táctil. */
function esIOS() {
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
let volumenOk = null;
function volumenControlable() {
  if (volumenOk === null) {
    if (esIOS()) volumenOk = false;
    else {
      const a = document.createElement("audio");
      try { a.volume = 0.5; volumenOk = a.volume === 0.5; } catch (_) { volumenOk = false; }
    }
  }
  return volumenOk;
}

function crearAudio() {
  if (audio) return audio;
  audio = document.createElement("audio");
  audio.preload = "none";
  audio.setAttribute("playsinline", "");
  audio.dataset.persistente = "";   // la navegación continua no lo toca
  try {
    const v = Number(localStorage.getItem(VOLUMEN));
    if (v >= 0 && v <= 1 && localStorage.getItem(VOLUMEN) !== null) audio.volume = v;
  } catch (_) { /* nada */ }
  audio.addEventListener("playing", () => { st.intento = 0; st.sinEmisionDesde = 0; cambiarFase("sonando"); vigilar(false); actualizarSesionMedia(true); });
  audio.addEventListener("waiting", () => { if (st.fase === "sonando") cambiarFase("conectando"); vigilar(true); });
  audio.addEventListener("stalled", () => vigilar(true));
  audio.addEventListener("error", () => { if (audio.getAttribute("src")) reconectar("error"); });
  audio.addEventListener("ended", () => reconectar("fin"));
  audio.addEventListener("pause", () => {
    // Pausa desde fuera (auriculares desconectados, llamada, controles del sistema).
    // Si en realidad terminó o se cortó el flujo, llegan «ended»/«error» enseguida: eso no es una pausa.
    if (!audio.getAttribute("src") || st.fase !== "sonando") return;
    const gen = st.generacion;
    setTimeout(() => {
      if (gen !== st.generacion || st.fase !== "sonando" || !audio.paused) return;
      if (audio.ended || audio.error || audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) reconectar("fin");
      else pausar();
    }, 250);
  });
  (raiz || document.body).appendChild(audio);
  return audio;
}

function vigilar(activo) {
  clearTimeout(st.vigilante);
  if (activo) st.vigilante = setTimeout(() => { if (st.fase !== "sonando") reconectar("lento"); }, ESPERA_BUFFER);
}

function cortarDescarga() {
  if (!audio) return;
  clearTimeout(st.vigilante);
  audio.removeAttribute("src");
  try { audio.load(); } catch (_) { /* nada */ }   // libera la conexión: no se descarga nada más
}

function cambiarFase(f) {
  st.fase = f;
  pintar();
}

/* ---------------- reproductor externo (Caster.fm) ----------------
   Un solo reproductor del proveedor por visita, dentro del panel flotante (que sobrevive a la
   navegación continua): mover un iframe de lugar lo recarga y cortaría el audio. Nuestro ▶ abre
   ese panel; el audio lo maneja el reproductor del proveedor (play, volumen, reconexión, pantalla
   de bloqueo). Al cerrar la radio se quita el reproductor y el audio se corta. */
function montarExterno() {
  const p = externo();
  if (!p || !raiz) return;
  const lugar = raiz.querySelector('[data-rr="externo"]');
  const firma = p.tipo + "/" + p.token + "/" + p.canal;
  if (lugar.dataset.firma === firma && lugar.firstElementChild) return;
  lugar.dataset.firma = firma;
  lugar.innerHTML = `<div class="cstrEmbed" data-type="newStreamPlayer" data-publicToken="${esc(p.token)}" data-theme="dark" data-color="e30613"${p.canal ? ` data-channelId="${esc(p.canal)}"` : ""} data-rendered="false"><a href="https://www.caster.fm">Shoutcast Hosting</a> <a href="https://www.caster.fm">Stream Hosting</a> <a href="https://www.caster.fm">Radio Server Hosting</a></div>`;
  if (typeof window.casterfmWidgetsRescan === "function") { window.casterfmWidgetsRescan(); return; }
  if (document.querySelector('script[src="' + CASTER_JS + '"]')) return;
  const s = document.createElement("script");
  s.src = CASTER_JS; s.async = true; s.dataset.persistente = "";
  s.onerror = () => { lugar.innerHTML = '<p class="rr-externo__error">No se pudo cargar el reproductor. Revisá la conexión y volvé a abrir la radio.</p>'; lugar.dataset.firma = ""; };
  document.head.appendChild(s);
}

/* Aviso de vuelta tras un corte (solo con el reproductor del proveedor abierto). No se puede saber si el
   reproductor de otro sitio sigue sonando, así que el aviso es discreto: no tapa nada, no recarga el
   reproductor y se va solo al tocar el reproductor, al cerrarlo con la ✕ o a los 3 minutos. */
function revisarVuelta(d) {
  const v = st.vuelta;
  if (st.fase !== "externo" || !externoMontado()) { v.corte = false; v.inicio = d && d.al_aire ? d.inicio || null : null; return; }
  if (!d.al_aire) { v.corte = true; return; }
  const otraEmision = Boolean(v.inicio && d.inicio && d.inicio !== v.inicio);
  if (v.corte || otraEmision) mostrarAvisoVuelta();
  v.corte = false;
  if (d.inicio) v.inicio = d.inicio;
}
function mostrarAvisoVuelta() {
  st.vuelta.aviso = true;
  clearTimeout(st.vuelta.temporizador);
  st.vuelta.temporizador = setTimeout(ocultarAvisoVuelta, AVISO_VUELTA_MS);
}
function ocultarAvisoVuelta() {
  if (!st.vuelta.aviso) return;
  st.vuelta.aviso = false;
  clearTimeout(st.vuelta.temporizador);
  pintar();
}
/* Estado nuevo de la radio: se guarda y se revisa si hubo un corte con el reproductor externo abierto. */
/* Indicador «RADIO EN VIVO» en todo el sitio, SOLO cuando la base confirma la emisión:
   · marca «EN VIVO» en los enlaces del menú a /radio/;
   · cinta roja bajo el encabezado que lleva a /radio/ (no en la portada, que ya tiene su tarjeta,
     ni en /radio/, ni con el reproductor abierto). Fuera del aire no se muestra nada. */
let firmaCinta = "";
function marcarEnVivo(d) {
  const aire = Boolean(d && d.habilitada && d.al_aire);
  document.querySelectorAll('a[href="/radio/"]').forEach((a) => a.classList.toggle("es-en-vivo", aire));
  if (aire) cargarCss();
  let c = document.querySelector("[data-rr-cinta]");
  const lugar = !document.querySelector("[data-radio-pagina]") && !document.getElementById("aire") && !st.abierta;
  if (!aire || !lugar) { if (c) c.remove(); firmaCinta = ""; return; }
  const partido = d.local && d.visitante ? d.local + " vs " + d.visitante : d.titulo || "Transmisión en vivo";
  const firma = partido + "|" + (d.campeonato || "");
  if (c && firma === firmaCinta) return;
  if (!c) {
    c = document.createElement("a");
    c.className = "rr-cinta"; c.href = "/radio/"; c.dataset.rrCinta = "";
    const h = document.getElementById("header");
    if (h && h.parentNode) h.after(c); else document.body.prepend(c);
  }
  c.innerHTML = '<span class="rr-placa">Radio en vivo</span><span class="rr-cinta__texto"></span><span class="rr-cinta__accion">Escuchar</span>';
  c.querySelector(".rr-cinta__texto").textContent = partido;
  c.setAttribute("aria-label", "Radio en vivo: " + partido + ". Escuchar");
  firmaCinta = firma;
}

function recibirEstado(d) {
  st.datos = d;
  revisarVuelta(d);
  pintar();
}

function desmontarExterno() {
  ocultarAvisoVuelta();
  st.vuelta.corte = false; st.vuelta.inicio = null;
  const lugar = raiz && raiz.querySelector('[data-rr="externo"]');
  if (lugar) { lugar.innerHTML = ""; lugar.dataset.firma = ""; }
}

function abrirExterno() {
  if (!st.abierta) abrir();
  st.fase = "externo";
  asegurarFlotante().then(() => { montarExterno(); ajustarVisibilidadFlotante(); expandir(true); pintar(); });
  iniciarSondeo();
}

/* Conecta al directo. DEBE llamarse dentro del toque del usuario (iPhone exige el gesto). */
function conectar() {
  const d = st.datos;
  if (!d || !d.audio_url) return;
  if (externo()) { abrirExterno(); return; }
  crearAudio();
  clearTimeout(st.temporizador);
  const gen = ++st.generacion;
  const sep = d.audio_url.includes("?") ? "&" : "?";
  audio.src = d.audio_url + sep + "rdtv=" + Date.now();   // siempre el directo (sin audio viejo en memoria)
  cambiarFase(st.intento ? "reconectando" : "conectando");
  vigilar(true);
  const p = audio.play();
  if (p && p.catch) p.catch((e) => {
    if (gen !== st.generacion) return;
    if (e && e.name === "NotAllowedError") { cortarDescarga(); cambiarFase("bloqueada"); }
    // Otros errores llegan también por el evento «error» → reconectar()
  });
  iniciarSondeo();
}

function pausar() {
  st.generacion++;
  clearTimeout(st.temporizador);
  cortarDescarga();
  cambiarFase("pausada");
}

function reconectar(motivo) {
  if (["pausada", "detenida", "terminada", "bloqueada"].includes(st.fase)) return;
  const gen = ++st.generacion;
  cortarDescarga();
  if (!navigator.onLine) { cambiarFase("sin-red"); return; }   // sigue al volver la conexión (evento online)
  let espera = ESPERAS[Math.min(st.intento, ESPERAS.length - 1)] * 1000;
  if (st.sinEmisionDesde) espera = Math.min(espera, ESPERA_CORTE * 1000);
  st.intento++;
  cambiarFase("reconectando");
  clearTimeout(st.temporizador);
  st.temporizador = setTimeout(async () => {
    if (gen !== st.generacion) return;
    try {
      st.datos = await pedirEstado();
    } catch (_) {
      if (gen === st.generacion) reconectar(motivo);  // el sitio tampoco responde: otro intento más tarde
      return;
    }
    if (gen !== st.generacion) return;
    if (!st.datos.al_aire) {
      // Radio apagada a propósito (panel o Broadcast Studio): la transmisión terminó.
      if (!st.datos.habilitada) { terminar(); return; }
      // Prendida pero sin audio: se cortó el codificador o el servidor. Se insiste un rato,
      // así el oyente no tiene que volver a tocar «Escuchar» después de un corte breve.
      if (!st.sinEmisionDesde) st.sinEmisionDesde = Date.now();
      if (Date.now() - st.sinEmisionDesde > GRACIA_CORTE) { terminar(); return; }
      reconectar(motivo);
      return;
    }
    st.sinEmisionDesde = 0;
    conectar();
  }, espera);
}

function terminar() {
  st.generacion++;
  clearTimeout(st.temporizador);
  cortarDescarga();
  st.intento = 0;
  cambiarFase("terminada");
}

function alternar() {
  if (externo()) {
    if (st.fase === "externo" && st.abierta) { expandir(!st.expandida); return; }
    if (st.datos.al_aire) { abrirExterno(); return; }
  }
  if (["sonando", "conectando", "reconectando", "sin-red"].includes(st.fase)) { pausar(); return; }
  st.intento = 0; st.sinEmisionDesde = 0;
  if (st.datos && st.datos.al_aire) { if (!st.abierta) abrir(); conectar(); return; }
  pedirEstado().then((d) => { st.datos = d; if (st.fase === "terminada" && d.al_aire) st.fase = "detenida"; pintar(); }).catch(() => {});
}

/* ---------------- sondeo del estado (marcador, reloj, fin) ---------------- */
function iniciarSondeo() {
  if (st.sondeo) return;
  const vuelta = async () => {
    st.sondeo = setTimeout(vuelta, intervaloSondeo());
    if (!st.abierta) return;
    try {
      const nuevo = await pedirEstado();
      recibirEstado(nuevo);
    } catch (_) { /* se reintenta en la próxima vuelta */ }
  };
  st.sondeo = setTimeout(vuelta, intervaloSondeo());
}
function intervaloSondeo() {
  if (document.hidden) return SONDEO_LENTO;
  return st.fase === "sonando" ? SONDEO_VISIBLE : st.fase === "externo" ? SONDEO_EXTERNO : SONDEO_LENTO;
}

function relojVisible() {
  clearInterval(st.reloj);
  st.reloj = setInterval(() => {
    if (document.hidden || !st.abierta || !st.datos || !st.datos.reloj || !st.datos.reloj.desde) return;
    const t = tiempoPartido(st.datos);
    poner("tiempo", (el) => { el.textContent = t; });
    if (st.fase === "sonando") poner("mini-estado", (el) => { el.lastElementChild.textContent = "En vivo · " + t; });
  }, 1000);
}

/* ---------------- Media Session (pantalla de bloqueo) ----------------
   Logo oficial (PNG cuadrado en 3 tamaños: iOS y Android eligen el que les sirve), nombre de la radio y
   partido/campeonato cuando hay. Los datos se vuelven a poner cada vez que el audio empieza a sonar
   ('playing'): Safari puede descartarlos al cargar el audio y antes no se reponían.
   Solo play/pausa: en directo no hay adelantar ni retroceder. */
const ARTE_RADIO = [
  { src: "/assets/img/iconos/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  { src: "/assets/img/iconos/icono-192.png", sizes: "192x192", type: "image/png" },
  { src: "/assets/img/iconos/icono-512.png", sizes: "512x512", type: "image/png" }
];
let firmaSesion = "";

function textoSesion(d) {
  const partido = d.local && d.visitante ? tituloCorto(d) : (d.titulo || "");
  const extra = [d.categoria, d.jornada].filter(Boolean).join(" · ");
  return {
    title: partido || "RedDeportiva Radio · En vivo",
    artist: d.campeonato && d.campeonato !== partido ? "RedDeportiva Radio · " + d.campeonato : "RedDeportiva Radio",
    album: extra || "En vivo"
  };
}

function actualizarSesionMedia(forzar = false) {
  if (!("mediaSession" in navigator) || externo()) return;   // con reproductor externo, la pantalla de bloqueo la maneja el proveedor
  try {
    const sonando = st.fase === "sonando";
    const texto = textoSesion(st.datos || {});
    const firma = texto.title + "|" + texto.artist + "|" + texto.album;
    if (forzar || firma !== firmaSesion || !navigator.mediaSession.metadata) {
      navigator.mediaSession.metadata = new MediaMetadata({
        ...texto,
        artwork: ARTE_RADIO.map((a) => ({ ...a, src: new URL(a.src, location.href).href }))
      });
      firmaSesion = firma;
    }
    navigator.mediaSession.playbackState = sonando ? "playing" : "paused";
    if (forzar) {
      prepararSesionMedia();
      // Transmisión en directo: sin duración ni posición (sin barra para adelantar).
      try { navigator.mediaSession.setPositionState({ duration: Infinity, playbackRate: 1, position: 0 }); } catch (_) { /* no soportado */ }
    }
  } catch (_) { /* navegadores sin soporte completo */ }
}

function prepararSesionMedia() {
  if (!("mediaSession" in navigator)) return;
  const accion = (n, fn) => { try { navigator.mediaSession.setActionHandler(n, fn); } catch (_) { /* no soportada */ } };
  accion("play", () => { if (!["sonando", "conectando"].includes(st.fase)) { st.intento = 0; conectar(); } });
  accion("pause", () => pausar());
  // En directo no hay adelantar ni retroceder. Misma configuración aprobada en el iPhone real por HTTPS
  // (13/12/2026, radio/diagnostico-iphone.html): solo play/pausa; «stop» tampoco se registra.
  ["stop", "seekbackward", "seekforward", "seekto", "previoustrack", "nexttrack"].forEach((n) => accion(n, null));
}

/* ---------------- abrir / cerrar / expandir ---------------- */
let flotantePromesa = null;
function asegurarFlotante() {   // una sola vez aunque se llame dos veces seguidas (abrir + reproductor externo)
  if (raiz) return Promise.resolve(raiz);
  return flotantePromesa || (flotantePromesa = crearFlotante());
}
async function crearFlotante() {
  await cargarCss();
  raiz = document.createElement("section");
  raiz.id = "rdtv-radio";
  raiz.className = "rr";
  raiz.dataset.persistente = "";
  raiz.setAttribute("aria-label", "RedDeportiva Radio");
  raiz.innerHTML = plantillaFlotante();
  document.body.appendChild(raiz);
  if (audio && audio.parentNode !== raiz) raiz.appendChild(audio);
  enlazarVolumen(raiz);
  relojVisible();
  return raiz;
}

function abrir() {
  st.abierta = true;
  document.documentElement.classList.add("radio-abierta");
  guardarSesion();
  asegurarFlotante().then(() => { ajustarVisibilidadFlotante(); pintar(); });
  prepararSesionMedia();
  navegacionContinua(true);
}

function cerrar() {
  st.generacion++;
  clearTimeout(st.temporizador);
  clearTimeout(st.sondeo); st.sondeo = null;
  cortarDescarga();
  desmontarExterno();
  st.fase = "detenida";
  st.abierta = false;
  st.expandida = false;
  document.documentElement.classList.remove("radio-abierta");
  if (raiz) { raiz.querySelector(".rr-hoja").hidden = true; raiz.hidden = true; }
  guardarSesion();
  firmaSesion = "";
  if ("mediaSession" in navigator) { try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = "none"; } catch (_) { /* nada */ } }
  navegacionContinua(false);
  pintar();
}

function expandir(si) {
  if (!raiz) return;
  st.expandida = si;
  const hoja = raiz.querySelector(".rr-hoja");
  hoja.hidden = !si;
  raiz.querySelectorAll("[aria-controls='rr-hoja']").forEach((b) => b.setAttribute("aria-expanded", String(si)));
  document.documentElement.classList.toggle("radio-expandida", si);
  if (si) hoja.querySelector("[data-rr-accion='alternar']")?.focus();
  else raiz.querySelector(".rr-mini__info")?.focus();
}

/* En /radio/ el reproductor ya está en la página: la barra flotante no hace falta. */
function ajustarVisibilidadFlotante() {
  if (!raiz) return;
  const enPagina = Boolean(document.querySelector("[data-radio-pagina]"));
  // Con reproductor externo, el panel flotante es donde suena: también se muestra en /radio/.
  const ext = externoMontado();
  raiz.hidden = !st.abierta || (enPagina && !ext);
  if (enPagina && st.expandida && !ext) expandir(false);
}

function enlazarVolumen(donde) {
  donde.querySelectorAll('[data-rr="volumen"]').forEach((r) => {
    if (r.dataset.enlazado) return;
    r.dataset.enlazado = "1";
    r.addEventListener("input", () => {
      crearAudio();
      audio.volume = Number(r.value) / 100;
      try { localStorage.setItem(VOLUMEN, String(audio.volume)); } catch (_) { /* nada */ }
      $$('[data-rr="volumen"]').forEach((o) => { if (o !== r) o.value = r.value; });
    });
  });
}

async function compartir() {
  const d = st.datos || {};
  const url = location.origin + "/radio/";
  const titulo = "Escuchá en vivo: " + tituloCorto(d) + " · RedDeportiva Radio";
  try {
    if (navigator.share) { await navigator.share({ title: titulo, text: titulo, url }); return; }
    await navigator.clipboard.writeText(url);
    aviso("Enlace copiado");
  } catch (e) {
    if (e && e.name === "AbortError") return;
    aviso("No se pudo compartir. Enlace: " + url);
  }
}

function aviso(texto) {
  const a = document.createElement("p");
  a.className = "rr-aviso"; a.setAttribute("role", "status"); a.textContent = texto;
  document.body.appendChild(a);
  setTimeout(() => a.remove(), 2600);
}

/* ---------------- eventos globales ---------------- */
/* Nunca radio y video a la vez: al abrir el video en vivo, la radio se pausa (no se cierra). */
document.addEventListener("click", (e) => {
  const v = e.target.closest('a[href*="youtube.com/"], a[href*="youtu.be/"]');
  if (v && ["sonando", "conectando", "reconectando"].includes(st.fase)) pausar();
}, true);

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-rr-accion], [data-radio-escuchar]");
  if (!b) return;
  if (b.hasAttribute("data-radio-escuchar")) {
    // Botón «Escuchar» de la portada o de /radio/: arranca dentro del toque
    e.preventDefault();
    const url = b.dataset.audioUrl;
    if (url && (!st.datos || !st.datos.audio_url)) st.datos = Object.assign({}, st.datos, { audio_url: url, al_aire: true, habilitada: true });
    if (externo()) { abrirExterno(); pedirEstado().then((d) => { st.datos = d; pintar(); }).catch(() => {}); return; }
    abrir();
    if (!["sonando", "conectando", "reconectando"].includes(st.fase)) { st.intento = 0; st.sinEmisionDesde = 0; conectar(); }
    if (!st.datos.campeonato) pedirEstado().then((d) => { st.datos = Object.assign({}, d, d.audio_url ? {} : { audio_url: st.datos.audio_url }); pintar(); }).catch(() => {});
    return;
  }
  const a = b.dataset.rrAccion;
  if (a === "video") { if (st.fase !== "detenida") pausar(); return; }
  if (a === "alternar") alternar();
  else if (a === "expandir") expandir(!st.expandida);
  else if (a === "contraer") expandir(false);
  else if (a === "cerrar") cerrar();
  else if (a === "compartir") compartir();
  else if (a === "cerrar-aviso") ocultarAvisoVuelta();
});

// Quien toca el reproductor del proveedor (para darle PLAY) pasa el foco a su iframe: el aviso ya cumplió.
window.addEventListener("blur", () => {
  setTimeout(() => {
    const a = document.activeElement;
    if (st.vuelta.aviso && a && a.tagName === "IFRAME" && a.closest('[data-rr="externo"]')) ocultarAvisoVuelta();
  }, 0);
});

document.addEventListener("keydown", (e) => { if (e.key === "Escape" && st.expandida) expandir(false); });
window.addEventListener("online", () => { if (st.fase === "sin-red") { st.intento = 0; reconectar("red"); } });
window.addEventListener("offline", () => { if (["sonando", "conectando", "reconectando"].includes(st.fase)) { st.generacion++; cortarDescarga(); cambiarFase("sin-red"); } });
document.addEventListener("visibilitychange", () => {
  // Página /radio/ sin escuchar: al volver a la pestaña se mira enseguida si empezó o terminó la emisión
  if (!document.hidden && !st.abierta && document.querySelector("[data-radio-pagina]")) pedirEstado().then(recibirEstado).catch(() => {});
  if (document.hidden || !st.abierta) return;
  if (st.sondeo) { clearTimeout(st.sondeo); st.sondeo = null; iniciarSondeo(); pedirEstado().then(recibirEstado).catch(() => {}); }
  // Al desbloquear el teléfono: si «suena» pero el audio quedó trabado, se reconecta al directo
  if (st.fase === "sonando" && audio) {
    const t = audio.currentTime, gen = st.generacion;
    setTimeout(() => { if (gen === st.generacion && st.fase === "sonando" && audio.currentTime === t) reconectar("trabado"); }, 4000);
  }
});

/* ---------------- navegación continua ---------------- */
let navActiva = false;
let navNumero = 0;
const EXCLUIR = /^\/(admin|api|img|assets|functions|pruebas|datos-prueba)(\/|$)|\.(jpe?g|png|webp|gif|svg|pdf|zip|xml|txt|json|mp3|mp4|ico)$/i;

function navegacionContinua(si) {
  if (si === navActiva) return;
  navActiva = si;
  if (si) {
    document.addEventListener("click", alClicEnlace);
    document.addEventListener("submit", alEnviar);
    window.addEventListener("popstate", alVolver);
  } else {
    document.removeEventListener("click", alClicEnlace);
    document.removeEventListener("submit", alEnviar);
  }
}

function urlNavegable(href) {
  let u;
  try { u = new URL(href, location.href); } catch (_) { return null; }
  if (u.origin !== location.origin || EXCLUIR.test(u.pathname)) return null;
  return u;
}

function alClicEnlace(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest("a[href]");
  if (!a || a.target && a.target !== "_self" || a.hasAttribute("download") || a.dataset.recargar !== undefined) return;
  const u = urlNavegable(a.href);
  if (!u) return;
  // Solo cambia el ancla en la misma página: lo hace el navegador
  if (u.pathname === location.pathname && u.search === location.search && u.hash) return;
  e.preventDefault();
  navegar(u.href, true);
}

function alEnviar(e) {
  const f = e.target;
  if (e.defaultPrevented || !(f instanceof HTMLFormElement) || (f.method || "get").toLowerCase() !== "get") return;
  const u = urlNavegable(f.action || location.href);
  if (!u) return;
  e.preventDefault();
  u.search = new URLSearchParams(new FormData(f)).toString();
  navegar(u.href, true);
}

function alVolver(e) {
  if (!navActiva) { if (e.state && e.state.rdtvRadio) location.reload(); return; }
  navegar(location.href, false);
}

async function navegar(url, nueva) {
  const numero = ++navNumero;
  document.documentElement.classList.add("radio-navegando");
  try {
    const r = await fetch(url, { headers: { Accept: "text/html" }, credentials: "same-origin" });
    const tipo = r.headers.get("Content-Type") || "";
    if (!tipo.includes("text/html")) throw new Error("no es html");
    const html = await r.text();
    if (numero !== navNumero) return;        // se tocó otro enlace mientras cargaba
    const doc = new DOMParser().parseFromString(html, "text/html");
    await cambiarDocumento(doc, numero);
    if (numero !== navNumero) return;
    if (nueva) history.pushState({ rdtvRadio: true }, "", r.url || url);
    else if (!history.state || !history.state.rdtvRadio) history.replaceState({ rdtvRadio: true }, "", location.href);
    const destino = new URL(r.url || url);
    const ancla = destino.hash && document.getElementById(decodeURIComponent(destino.hash.slice(1)));
    if (ancla) ancla.scrollIntoView(); else window.scrollTo(0, 0);
    const principal = document.getElementById("contenido");
    if (principal) { principal.setAttribute("tabindex", "-1"); principal.focus({ preventScroll: true }); }
  } catch (_) {
    location.href = url;                     // plan B: navegación normal (el audio se corta)
  } finally {
    if (numero === navNumero) document.documentElement.classList.remove("radio-navegando");
  }
}

async function cambiarDocumento(doc, numero) {
  /* 1. Hojas de estilo: se agregan las nuevas (esperando a que carguen) y se quitan las que sobran */
  const nuevas = [...doc.head.querySelectorAll('link[rel="stylesheet"]')].map((l) => new URL(l.getAttribute("href"), location.href).href);
  const actuales = [...document.head.querySelectorAll('link[rel="stylesheet"]')];
  const cargas = [];
  for (const href of nuevas) {
    if (actuales.some((l) => l.href === href)) continue;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href;
    cargas.push(new Promise((ok) => { l.onload = l.onerror = ok; setTimeout(ok, 3000); }));
    document.head.appendChild(l);
  }
  await Promise.all(cargas);
  if (numero !== navNumero) return;
  // Se quitan las hojas que la página nueva no usa, salvo las del reproductor (siguen en pantalla)
  actuales.forEach((l) => { if (!nuevas.includes(l.href) && !l.hasAttribute("data-persistente") && !l.href.includes("/css/radio.css")) l.remove(); });

  /* 2. Título y descripción */
  document.title = doc.title;
  const desc = doc.querySelector('meta[name="description"]');
  const descActual = document.querySelector('meta[name="description"]');
  if (desc && descActual) descActual.setAttribute("content", desc.getAttribute("content") || "");
  const canon = doc.querySelector('link[rel="canonical"]'), canonActual = document.querySelector('link[rel="canonical"]');
  if (canon && canonActual) canonActual.href = canon.href;

  /* 3. Cuerpo: todo menos el reproductor */
  document.body.className = doc.body.className;
  [...document.body.childNodes].forEach((n) => { if (!(n.nodeType === 1 && n.hasAttribute("data-persistente"))) n.remove(); });
  const scripts = [];
  const ancla = raiz && raiz.parentNode === document.body ? raiz : null;
  [...doc.body.childNodes].forEach((n) => {
    if (n.nodeType === 1 && n.id === "rdtv-radio") return;
    const nodo = document.adoptNode(n);
    if (nodo.nodeType === 1) {
      (nodo.tagName === "SCRIPT" ? [nodo] : [...nodo.querySelectorAll("script")]).forEach((s) => scripts.push(s));
    }
    document.body.insertBefore(nodo, ancla);
  });

  /* 4. Scripts de la página, en orden (los adoptados no se ejecutan solos) */
  for (const viejo of scripts) {
    const tipo = (viejo.getAttribute("type") || "").toLowerCase();
    if (tipo && !["text/javascript", "module", "application/javascript"].includes(tipo)) continue;  // JSON, ld+json…
    const src = viejo.getAttribute("src");
    if (src && /\/js\/radio\.js/.test(src)) { viejo.remove(); continue; }
    const s = document.createElement("script");
    for (const at of viejo.attributes) s.setAttribute(at.name, at.value);
    if (src && tipo === "module") s.src = src + (src.includes("?") ? "&" : "?") + "nav=" + navNumero;   // un módulo se ejecuta una vez por dirección
    if (!src) s.textContent = viejo.textContent;
    const listo = src ? new Promise((ok) => { s.onload = s.onerror = ok; setTimeout(ok, 5000); }) : null;
    viejo.replaceWith(s);
    if (listo && tipo !== "module") await listo;
  }
  ajustarVisibilidadFlotante();
  iniciarPagina();
}

/* ---------------- arranque ---------------- */
function iniciarPagina() {
  // Página /radio/: reproductor completo dentro del contenido
  const pagina = document.querySelector("[data-radio-pagina]");
  if (pagina && !pagina.querySelector("[data-rr-full]")) {
    cargarCss();
    pagina.innerHTML = plantillaCompleta();
    enlazarVolumen(pagina);
    try { st.datos = JSON.parse(pagina.dataset.estado || "null") || st.datos; } catch (_) { /* nada */ }
    pintar();
    pedirEstado().then((d) => { st.datos = d; pintar(); }).catch(() => {});
    relojVisible();
    vigilarPagina();
  }
}

function arrancar() {
  iniciarPagina();
  // Venía escuchando y la página se recargó (o se abrió otra sin navegación continua):
  // se muestra el reproductor en pausa; el navegador no permite que suene solo.
  let previa = null;
  try { previa = JSON.parse(sessionStorage.getItem(SESION) || "null"); } catch (_) { previa = null; }
  // Resto de las páginas (no portada ni /radio/): una sola consulta para el indicador «RADIO EN VIVO»
  // (directa a Supabase; no gasta Functions de Cloudflare). La portada consulta por su cuenta (js/en-vivo.js).
  const conIndicador = !document.querySelector("[data-radio-pagina]") && !document.getElementById("aire");
  if (conIndicador && !(previa && Date.now() - previa.t < 6 * 3600 * 1000)) {
    pedirEstado().then((d) => { if (!st.datos) st.datos = d; marcarEnVivo(d); }).catch(() => {});
  }
  if (previa && Date.now() - previa.t < 6 * 3600 * 1000) {
    pedirEstado().then((d) => {
      st.datos = d;
      if (!d.al_aire) { try { sessionStorage.removeItem(SESION); } catch (_) { /* nada */ } return; }
      st.fase = proveedorDe(d.audio_url) ? "detenida" : "bloqueada";   // externo: se vuelve a abrir con ▶
      abrir();
      iniciarSondeo();
    }).catch(() => {});
  }
}

document.addEventListener("rdtv:estado-portada", (e) => {
  const r = e.detail && e.detail.radio;
  if (r) { try { marcarEnVivo(r); } catch (_) { /* nada */ } }
  if (!r || !st.datos) return;
  if (r.al_aire !== st.datos.al_aire || r.audio_url !== st.datos.audio_url) recibirEstado(r);
});

window.RDTVRadio = { estado: () => ({ fase: st.fase, abierta: st.abierta, datos: st.datos }), cerrar, pausar, alternar };
arrancar();
