/* =========================================================
   Plantillas HTML generadas en el servidor (Cloudflare Pages Functions).
   Incluyen título, descripción y Open Graph completos para que Facebook
   y WhatsApp muestren la vista previa (sus robots no ejecutan JS).
   Usan la cabecera, el pie y los estilos de la web principal.
   Todo dato se escapa con esc(): nunca se inserta HTML del contenido.
   ========================================================= */

import { etiquetasJornadas } from "./datos.js";

/* Transición entre páginas (css/visual.css): si el navegador la cancela (p. ej. al cambiar el tamaño de la
   ventana justo al navegar) lanza "Transition was aborted…" como error de promesa. Es inofensivo; se atiende
   la promesa para que no aparezca, sin tocar la animación. Va en el <head> porque "pagereveal" ocurre antes
   de que se ejecuten los scripts del final de la página. Misma línea en index.html. */
const SCRIPT_TRANSICION = 'function f(e){var t=e&&e.viewTransition;if(t)["ready","finished","updateCallbackDone"].forEach(function(k){t[k]&&t[k].catch&&t[k].catch(function(){})})}addEventListener("pagereveal",f);addEventListener("pageswap",f);';
const SITIO = "La Red Deportiva TV";
const IMAGEN_POR_DEFECTO = "/assets/img/fotos/futbol-duelo-1600.jpg";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const TIPOS = { partido: "Partido", jornada: "Jornada", campeonato: "Campeonato", evento: "Evento", pendiente: "Cobertura" };

export function esc(valor) {
  return String(valor == null ? "" : valor)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function absoluta(url, origen) {
  try {
    const u = new URL(url || IMAGEN_POR_DEFECTO, origen);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : new URL(IMAGEN_POR_DEFECTO, origen).href;
  } catch (e) {
    return new URL(IMAGEN_POR_DEFECTO, origen).href;
  }
}

function recortar(texto, max) {
  const t = String(texto || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

export function fechaLegible(fecha) {
  if (!fecha) return "";
  const d = new Date(String(fecha).slice(0, 10) + "T00:00:00Z");
  if (isNaN(d)) return "";
  return d.getUTCDate() + " de " + MESES[d.getUTCMonth()] + " de " + d.getUTCFullYear();
}

function fechaCorta(fecha) {
  if (!fecha) return "";
  const d = new Date(String(fecha).slice(0, 10) + "T00:00:00Z");
  if (isNaN(d)) return "";
  return d.getUTCDate() + " " + MESES[d.getUTCMonth()].slice(0, 3) + " " + d.getUTCFullYear();
}

function parrafos(texto) {
  return String(texto || "")
    .split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>").join("\n");
}

function esPrueba(ctx, item) {
  return Boolean(item && item.prueba) || new URL(ctx.request.url).hostname.endsWith(".pages.dev");
}

const ICONO_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='8' fill='%23e30613'/%3E%3Ctext x='32' y='45' font-family='Arial Black,Arial' font-weight='900' font-size='34' fill='%23fff' text-anchor='middle'%3ETV%3C/text%3E%3C/svg%3E";

/* Datos estructurados (schema.org) para buscadores. "<" se escapa para que
   ningún texto del contenido pueda cerrar la etiqueta <script>. */
function bloqueJsonLd(datos) {
  if (!datos) return "";
  return '<script type="application/ld+json">' + JSON.stringify(datos).replace(/</g, "\\u003c") + "</script>";
}

/* ---------- Marco de la web (estilo «app deportiva») ----------
   Menú lateral en computadora (en celular se abre con el botón ☰), barra superior con el buscador
   y, en celular, barra inferior con los cuatro accesos principales. index.html y 404.html repiten
   este mismo marco en HTML fijo: si se cambia acá, cambiarlo también allá. */
const ICONOS = {
  inicio: '<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/>',
  noticias: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  fotos: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
  campeonatos: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8"/>',
  videos: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  radio: '<circle cx="12" cy="12" r="2.5"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
  agenda: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7.5 14h3v3h-3z"/>',
  nosotros: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 6"/>',
  buscar: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>'
};
export function icono(nombre) {
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[nombre] || ""}</svg>`;
}

function seccionDe(ruta) {
  if (ruta === "/" || ruta === "/index.html") return "inicio";
  if (ruta.startsWith("/noticias")) return "noticias";
  if (ruta.startsWith("/campeonatos")) return "campeonatos";
  if (ruta.startsWith("/agenda")) return "agenda";
  if (ruta.startsWith("/radio")) return "radio";
  if (/^\/(coberturas|dias|jornadas|albumes)/.test(ruta)) return "fotos";
  return "";
}

export function marcoApp(ruta, { q = "" } = {}) {
  const s = seccionDe(ruta);
  const actual = (n) => (s === n ? ' aria-current="page"' : "");
  const item = (n, url, texto) => `<li><a class="lado__item" href="${url}"${actual(n)}>${icono(n)}<span>${texto}</span></a></li>`;
  const antes = `
  <nav class="lado" id="nav" aria-label="Navegación principal">
    <a class="lado__logo" href="/" aria-label="La Red Deportiva TV, ir al inicio"><img src="/assets/img/logo/logo-reddeportivatv.jpg" alt="RedDeportivaTV" width="834" height="375"></a>
    <ul class="lado__lista">
      ${item("inicio", "/", "Inicio")}
      ${item("noticias", "/noticias", "Noticias")}
      ${item("fotos", "/coberturas", "Fotos")}
      ${item("agenda", "/agenda/", "Agenda")}
      ${item("radio", "/radio/", "Radio en vivo")}
      ${item("campeonatos", "/#campeonatos", "Campeonatos")}
      ${item("videos", "/#videos", "Videos")}
      ${item("nosotros", "/#nosotros", "Nosotros")}
    </ul>
    <p class="lado__pie">¿Tenés un torneo?<a href="/#contacto">Contratar cobertura</a></p>
  </nav>
  <header class="arriba" id="header">
    <a class="arriba__logo" href="/" aria-label="La Red Deportiva TV, ir al inicio"><img src="/assets/img/logo/logo-reddeportivatv.jpg" alt="RedDeportivaTV" width="834" height="375"></a>
    <form class="arriba__buscar" action="/coberturas" method="get" role="search">
      ${icono("buscar")}
      <label class="solo-lectores" for="qArriba">Buscar fotos por equipo, campeonato o fecha</label>
      <input id="qArriba" name="q" type="search" value="${esc(q)}" placeholder="Buscar fotos…" autocomplete="off" enterkeyhint="search">
      <button type="submit">Buscar</button>
    </form>
    <button class="arriba__menu" id="navToggle" type="button" aria-expanded="false" aria-controls="nav" aria-label="Abrir menú">${icono("menu")}</button>
  </header>`;
  const inferior = `
  <nav class="inferior" aria-label="Accesos rápidos">
    <a href="/"${actual("inicio")}>${icono("inicio")}Inicio</a>
    <a href="/noticias"${actual("noticias")}>${icono("noticias")}Noticias</a>
    <a href="/coberturas"${actual("fotos")}>${icono("fotos")}Fotos</a>
    <a href="/coberturas#buscar" data-buscar>${icono("buscar")}Buscar</a>
  </nav>`;
  return { antes, inferior };
}

export function documento({ ctx, titulo, descripcion, imagen, imagenAlt, tipo, cuerpo, noindex, estado, canonica, jsonLd = null, extraJs = [], extraCss = [], modulos = [], og = null }) {
  const url = new URL(ctx.request.url);
  const origen = url.origin;
  const canon = canonica || origen + url.pathname;
  const tituloCompleto = titulo ? titulo + " | " + SITIO : SITIO;
  const desc = recortar(descripcion, 200);
  const img = absoluta(imagen, origen);
  // og: datos propios para compartir (p. ej. una foto suelta de una cobertura:
  // misma página canónica, pero la vista previa muestra ESA foto).
  const ogTitulo = (og && og.titulo) || titulo || SITIO;
  const ogUrl = (og && og.url) || canon;
  const marco = marcoApp(url.pathname, { q: url.pathname.startsWith("/coberturas") ? url.searchParams.get("q") || "" : "" });

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(tituloCompleto)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta name="theme-color" content="#0a0a0a">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="apple-touch-icon" href="/assets/img/iconos/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-title" content="RedDeportivaTV">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  ${noindex ? '<meta name="robots" content="noindex, nofollow">' : ""}
  <link rel="canonical" href="${esc(canon)}">

  <meta property="og:site_name" content="${SITIO}">
  <meta property="og:locale" content="es_PY">
  <meta property="og:type" content="${esc(tipo)}">
  <meta property="og:title" content="${esc(ogTitulo)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:url" content="${esc(ogUrl)}">
  <meta property="og:image" content="${esc(img)}">${og && og.ancho && og.alto ? `
  <meta property="og:image:width" content="${esc(og.ancho)}">
  <meta property="og:image:height" content="${esc(og.alto)}">` : ""}
  <meta property="og:image:alt" content="${esc(imagenAlt || titulo || SITIO)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(ogTitulo)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${esc(img)}">
  ${noindex ? "" : bloqueJsonLd(jsonLd)}

  <link rel="icon" href="${ICONO_FAVICON}">
  <link rel="preload" href="/assets/fuentes/archivo-800-semicondensada.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fuentes/manrope-400-700.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/css/styles.css?v=2026-12-05b">
  <link rel="stylesheet" href="/css/fuentes.css?v=2026-12-07">
  <link rel="stylesheet" href="/css/publicacion.css?v=2026-12-05b">
  <link rel="stylesheet" href="/css/coberturas.css?v=2026-12-05b">
  <link rel="stylesheet" href="/css/visual.css?v=2026-12-05b">
  <link rel="stylesheet" href="/css/app.css?v=2026-12-07">
  <link rel="stylesheet" href="/css/tipografia.css?v=2026-12-07b">
${extraCss.map((h) => `  <link rel="stylesheet" href="${esc(h)}">`).join("\n")}
  <script>${SCRIPT_TRANSICION}</script>
</head>
<body class="app">
  <a class="skip-link" href="#contenido">Saltar al contenido</a>
${marco.antes}

  <main id="contenido" class="pub">
${cuerpo}
  </main>

  <footer class="footer">
    <div class="container footer__inner">
      <img src="/assets/img/logo/logo-reddeportivatv.jpg" alt="RedDeportivaTV" width="834" height="375" class="footer__logo" loading="lazy">
      <p class="footer__text">Fotografía deportiva, resúmenes y transmisiones en vivo desde Ciudad del Este</p>
      <div class="footer__social" id="footerSocial"></div>
      <p class="footer__copy">© <span id="year">${new Date().getUTCFullYear()}</span> RedDeportivaTV. Todos los derechos reservados.</p>
    </div>
  </footer>
${marco.inferior}

  <dialog class="lightbox" id="lightbox" aria-label="Foto ampliada">
    <button class="lightbox__close" id="lightboxClose" aria-label="Cerrar">&times;</button>
    <img id="lightboxImg" alt="">
    <p class="lightbox__caption" id="lightboxCaption"></p>
  </dialog>

  <script src="/js/data.js"></script>
  <script src="/js/main.js"></script>
  <script src="/js/publicacion.js"></script>
  <script src="/js/coberturas.js"></script>
${extraJs.map((s) => `  <script src="${esc(s)}"></script>`).join("\n")}
${modulos.map((s) => `  <script type="module" src="${esc(s)}"></script>`).join("\n")}
  <script type="module" src="/js/radio.js?v=2026-12-18"></script>
</body>
</html>`;

  const cabeceras = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": estado === 200 ? "public, max-age=60" : "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin"
  };
  if (noindex) cabeceras["X-Robots-Tag"] = "noindex, nofollow";
  return new Response(html, { status: estado, headers: cabeceras });
}

/* ---------- Piezas reutilizables ---------- */

function migas(pasos) {
  return `<nav class="migas" aria-label="Ubicación"><ol>${pasos.map((p, i) =>
    i === pasos.length - 1
      ? `<li aria-current="page">${esc(p.texto)}</li>`
      : `<li><a href="${esc(p.url)}">${esc(p.texto)}</a></li>`).join("")}</ol></nav>`;
}

function rutaCampeonato(c) { return "/campeonatos/" + c.slug; }
function rutaCategoria(c, k) { return "/campeonatos/" + c.slug + "/" + k.slug; }
function rutaJornada(j) { return "/jornadas/" + j.slug; }

/* Textos por estado público. Lo que "no_aplica" no se menciona: la web
   nunca promete contenido que no va a existir. */
const AVISO_FOTOS = {
  preparacion: { corto: "Fotos en preparación", titulo: "Estamos preparando las fotografías", texto: "Van a estar disponibles en esta misma página." },
  pendiente: { corto: "Fotos próximamente", titulo: "Fotografías próximamente", texto: "Las fotos de esta cobertura todavía no están cargadas." }
};
const AVISO_VIDEO = {
  edicion: { corto: "Video en edición", titulo: "Estamos preparando el video resumen", texto: "Va a estar disponible en esta misma página." },
  pendiente: { corto: "Video próximamente", titulo: "Video resumen próximamente", texto: "Todavía no hay video resumen de esta cobertura." }
};

/* Video general del día (un solo resumen para todos los partidos) */
const AVISO_VIDEO_DIA = {
  edicion: { corto: "Video resumen en edición", titulo: "Estamos preparando el video resumen del día", texto: "Incluye todos los partidos y va a aparecer acá apenas esté listo." },
  pendiente: { corto: "Video resumen próximamente", titulo: "Video resumen del día próximamente", texto: "Va a incluir todos los partidos de este día." }
};

/* Indicadores de disponibilidad de una tarjeta.
   - Día: "Fotos" (o "Fotos de 8 de 10 partidos" mientras se van publicando)
     y "Video resumen" del día.
   - Partido dentro de un día: no promete video propio (el resumen es del día). */
function indicadores(t, { partidoDelDia = false } = {}) {
  const partes = [];
  if (t.fotos) {
    let texto = "Fotos";
    if (t.esDia && t.partidos > 1 && t.partidosConFotos < t.partidos) texto = "Fotos de " + t.partidosConFotos + " de " + t.partidos + " partidos";
    else if (partidoDelDia && t.cantidadFotos) texto = "Fotos · " + t.cantidadFotos;
    partes.push('<span class="ind ind--fotos">' + texto + "</span>");
  }
  if (t.video) partes.push('<span class="ind ind--video">' + (t.esDia ? "Video resumen" : "Video") + "</span>");
  const af = !t.fotos && AVISO_FOTOS[t.estadoFotos];
  const av = !t.video && !partidoDelDia && (t.esDia ? AVISO_VIDEO_DIA : AVISO_VIDEO)[t.estadoVideo];
  if (af) partes.push('<span class="ind ind--prep">' + af.corto + "</span>");
  if (av) partes.push('<span class="ind ind--prep">' + av.corto + "</span>");
  return partes.length ? `<div class="ind-lista">${partes.join("")}</div>` : "";
}

function avisoContenido(a, id) {
  return a ? `<section class="cob-aviso"${id ? ` id="${id}"` : ""}><p class="cob-aviso__titulo">${esc(a.titulo)}</p><p>${esc(a.texto)}</p></section>` : "";
}

/* Cobertura del día: UNA tarjeta por campeonato y fecha real. */
function tarjetaDia(t, { cargaInmediata = false } = {}) {
  const cuenta = t.partidos > 0 ? t.partidos + (t.partidos === 1 ? " partido" : " partidos") : "Cobertura general";
  return `
      <article class="tarjeta tarjeta--dia">
        <a class="tarjeta__enlace" href="${esc(t.ruta)}">
          <div class="tarjeta__media${t.video && !t.fotos ? " tarjeta__media--video" : ""}">
            ${t.imagen
              ? `<img src="${esc(t.imagen)}" data-alternativa="${esc(t.imagenAlternativa || "")}" alt="" loading="${cargaInmediata ? "eager" : "lazy"}" decoding="async">`
              : `<span class="tarjeta__sin-imagen" aria-hidden="true">TV</span>`}
            <span class="tarjeta__cuenta">${esc(cuenta)}</span>
          </div>
          <div class="tarjeta__cuerpo">
            <p class="tarjeta__fecha"><time datetime="${esc(t.fecha)}">${esc(fechaCorta(t.fecha))}</time> · Cobertura del día</p>
            <h3 class="tarjeta__titulo">${esc(t.titulo)}</h3>
            ${t.categorias.length ? `<p class="tarjeta__meta">${t.categorias.map(esc).join(" · ")}</p>` : ""}
            ${indicadores(t)}
          </div>
        </a>
      </article>`;
}

export function tarjeta(t, { cargaInmediata = false } = {}) {
  if (t.esDia) return tarjetaDia(t, { cargaInmediata });
  const meta = [t.campeonato, t.categoria, t.jornada].filter(Boolean).map(esc).join(" · ");
  return `
      <article class="tarjeta">
        <a class="tarjeta__enlace" href="/coberturas/${esc(t.slug)}">
          <div class="tarjeta__media${t.video && !t.fotos ? " tarjeta__media--video" : ""}">
            ${t.imagen
              ? `<img src="${esc(t.imagen)}" data-alternativa="${esc(t.imagenAlternativa || "")}" alt="" loading="${cargaInmediata ? "eager" : "lazy"}" decoding="async">`
              : `<span class="tarjeta__sin-imagen" aria-hidden="true">TV</span>`}
          </div>
          <div class="tarjeta__cuerpo">
            ${t.fecha ? `<p class="tarjeta__fecha"><time datetime="${esc(t.fecha)}">${esc(fechaCorta(t.fecha))}</time>${t.tipo && t.tipo !== "partido" ? ` · ${esc(TIPOS[t.tipo] || "")}` : ""}</p>` : ""}
            <h3 class="tarjeta__titulo">${esc(t.titulo)}</h3>
            ${meta ? `<p class="tarjeta__meta">${meta}</p>` : ""}
            ${indicadores(t)}
          </div>
        </a>
      </article>`;
}

export function tarjetaVideo(t) {
  return `
      <article class="tarjeta tarjeta--video">
        <a class="tarjeta__enlace" href="${esc(t.ruta || "/coberturas/" + t.slug)}#video">
          <div class="tarjeta__media tarjeta__media--video">
            <img src="https://i.ytimg.com/vi/${esc(t.video)}/mqdefault.jpg" alt="" loading="lazy" decoding="async">
          </div>
          <div class="tarjeta__cuerpo">
            <h3 class="tarjeta__titulo">${esc(t.titulo)}</h3>
            <p class="tarjeta__meta">${[t.campeonato, fechaCorta(t.fecha)].filter(Boolean).map(esc).join(" · ")}</p>
          </div>
        </a>
      </article>`;
}

function marcador(p) {
  if (!p) return "";
  const goles = p.goles_local != null && p.goles_visitante != null;
  return `<div class="marcador" aria-label="Resultado">
        <span class="marcador__equipo">${esc(p.equipo_local)}</span>
        <span class="marcador__resultado">${goles ? esc(p.goles_local) + " – " + esc(p.goles_visitante) : "vs"}</span>
        <span class="marcador__equipo">${esc(p.equipo_visitante)}</span>
      </div>`;
}

function botonesCompartir(titulo) {
  return `<div class="compartir" data-compartir data-titulo="${esc(titulo)}">
        <span class="compartir__titulo">Compartir</span>
        <a class="compartir__btn compartir__btn--fb" data-red="facebook" href="#" target="_blank" rel="noopener">Facebook</a>
        <a class="compartir__btn compartir__btn--wa" data-red="whatsapp" href="#" target="_blank" rel="noopener">WhatsApp</a>
        <button class="compartir__btn" type="button" data-red="nativo" hidden>Más opciones…</button>
        <button class="compartir__btn" type="button" data-red="copiar">Copiar enlace</button>
      </div>`;
}

/* Reproductor de YouTube (se carga recién al tocar play; ver js/cobertura.js).
   Siempre ofrece "Ver en YouTube" por si el video no permite reproducirse acá. */
function bloqueVideo(id, titulo, etiqueta, extra = "") {
  return `<section class="cob-video" id="video" aria-label="${esc(etiqueta)}">
        <div class="cob-video__marco" data-youtube="${esc(id)}" data-titulo="${esc(titulo)}">
          <img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" class="cob-video__miniatura" loading="eager">
          <button class="cob-video__play" type="button" aria-label="Reproducir: ${esc(etiqueta)}">
            <svg viewBox="0 0 68 48" width="68" height="48" aria-hidden="true"><path fill="#e30613" d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.2.4 34 .4 34 .4s-21.2 0-26.5 1.3a8.5 8.5 0 0 0-6 6A89 89 0 0 0 .2 24a89 89 0 0 0 1.3 16.3 8.5 8.5 0 0 0 6 6C12.8 47.6 34 47.6 34 47.6s21.2 0 26.5-1.3a8.5 8.5 0 0 0 6-6A89 89 0 0 0 67.8 24a89 89 0 0 0-1.3-16.3Z"/><path fill="#fff" d="m27 34 18-10-18-10z"/></svg>
          </button>
        </div>
        <p class="cob-video__alternativa">¿No se reproduce? <a href="https://www.youtube.com/watch?v=${esc(id)}" target="_blank" rel="noopener">Ver en YouTube ↗</a>${extra}</p>
      </section>`;
}

/* ---------- Página de una cobertura ---------- */

export function paginaCobertura(ctx, c) {
  const pasos = [{ texto: "Inicio", url: "/" }, { texto: "Coberturas", url: "/coberturas" }];
  if (c.campeonato) pasos.push({ texto: c.campeonato.nombre, url: rutaCampeonato(c.campeonato) });
  if (c.dia) pasos.push({ texto: fechaCorta(c.fecha), url: c.dia.ruta });
  if (c.campeonato && c.categoria) pasos.push({ texto: c.categoria.nombre, url: rutaCategoria(c.campeonato, c.categoria) });
  if (c.jornada) pasos.push({ texto: c.jornada.nombre, url: rutaJornada(c.jornada) });
  pasos.push({ texto: c.titulo });

  const p = c.partido;
  const meta = [fechaLegible(c.fecha), c.campeonato && c.campeonato.nombre, c.categoria && c.categoria.nombre,
    c.jornada && c.jornada.nombre, p && p.fase, p && p.lugar].filter(Boolean).map(esc).join(" · ");

  // Video: el propio del partido (si hubo uno aparte) o, si no, el resumen general
  // del día, que incluye este partido. Solo se anuncia lo que va a existir.
  const enlaceDia = c.dia ? ` · <a href="${esc(c.dia.ruta)}">Ver todos los partidos del día</a>` : "";
  let video;
  if (c.video) video = bloqueVideo(c.video, c.titulo, "Video resumen");
  else if (c.dia && c.dia.video) video = bloqueVideo(c.dia.video, "Resumen del día · " + c.titulo, "Video resumen del día (incluye este partido)", enlaceDia);
  else if (c.estadoVideo === "no_aplica") video = avisoContenido(c.dia ? AVISO_VIDEO_DIA[c.dia.estadoVideo] : null, "video");
  else video = avisoContenido(AVISO_VIDEO[c.estadoVideo], "video");

  // ?foto=N: enlace directo a una foto (al compartirla se ve esa foto en la vista previa)
  const nFoto = Number(new URL(ctx.request.url).searchParams.get("foto")) || 0;
  const fotoCompartida = c.fotosDisponibles && nFoto >= 1 && nFoto <= c.fotos.length ? c.fotos[nFoto - 1] : null;

  const galeria = c.fotosDisponibles && c.fotos.length
    ? `<section class="cob-galeria" aria-label="Fotografías">
        <h2 class="cob-subtitulo">Fotografías <span>(${c.fotos.length})</span></h2>
        <p class="cob-galeria__ayuda">Tocá una foto para verla grande y pasar a la siguiente.</p>
        <div class="gallery__grid pub__galeria" id="albumGrid" data-enlaces="1"${c.descargaPermitida ? ' data-descarga="1"' : ""} data-titulo="${esc(c.titulo)}">${c.fotos.map((f, i) => `
          <figure class="gallery__item${i === 0 ? " gallery__item--wide" : ""}" id="foto-${i + 1}">
            <button class="gallery__btn" type="button" data-src="${esc(f.src)}" data-caption="${esc(f.descripcion || "")}" aria-label="Ampliar foto ${i + 1}: ${esc(f.alt || c.titulo)}">
              <img src="${esc(i === 0 ? f.src : f.mini || f.src)}" alt="${esc(f.alt || c.titulo)}" loading="${i < 3 ? "eager" : "lazy"}" decoding="async"${f.ancho && f.alto ? ` width="${esc(f.ancho)}" height="${esc(f.alto)}"` : ""}>
            </button>
            ${f.descripcion ? `<figcaption class="gallery__caption">${esc(f.descripcion)}</figcaption>` : ""}
          </figure>`).join("")}
        </div>
      </section>`
    : avisoContenido(AVISO_FOTOS[c.estadoFotos], "fotos");

  const cuerpo = `
    <article class="container pub__articulo pub__articulo--ancho cob">
      ${migas(pasos)}
      <p class="eyebrow">${esc(TIPOS[c.tipo] || "Cobertura")}</p>
      <h1 class="pub__titulo">${esc(c.titulo)}</h1>
      ${meta ? `<p class="pub__meta">${meta}</p>` : ""}
      ${c.tipo === "partido" ? marcador(p) : ""}
      ${c.descripcion ? `<p class="pub__bajada">${esc(c.descripcion)}</p>` : ""}
      ${botonesCompartir(c.titulo)}
      ${video}
      ${galeria}
      ${c.dia || c.jornada ? `<p class="cob-volver">${c.dia ? `<a class="link-arrow" href="${esc(c.dia.ruta)}">Todos los partidos del ${esc(fechaCorta(c.fecha))}</a>` : ""}${c.jornada ? `<a class="link-arrow" href="${esc(rutaJornada(c.jornada))}">Ver todos los partidos de ${esc(c.jornada.nombre)}</a>` : ""}</p>` : ""}
    </article>`;

  return documento({
    ctx, titulo: c.titulo,
    descripcion: c.descripcion || [TIPOS[c.tipo], c.campeonato && c.campeonato.nombre, c.categoria && c.categoria.nombre, c.jornada && c.jornada.nombre, fechaLegible(c.fecha)].filter(Boolean).join(" · "),
    imagen: fotoCompartida ? fotoCompartida.src : c.portada,
    imagenAlt: fotoCompartida ? fotoCompartida.alt || c.titulo : c.portada_alt, tipo: "article", cuerpo,
    noindex: esPrueba(ctx, c), estado: 200, extraJs: ["/js/cobertura.js"],
    og: fotoCompartida ? {
      titulo: "Foto " + nFoto + " de " + c.fotos.length + " · " + c.titulo,
      url: new URL(ctx.request.url).origin + "/coberturas/" + c.slug + "?foto=" + nFoto,
      ancho: fotoCompartida.ancho, alto: fotoCompartida.alto
    } : null
  });
}

/* ---------- Catálogo /coberturas ---------- */

function opcion(valor, texto, actual) {
  return `<option value="${esc(valor)}"${String(valor) === String(actual) ? " selected" : ""}>${esc(texto)}</option>`;
}

export function formularioBusqueda(f, cat, { compacto = false } = {}) {
  const camp = cat.campeonatos.find((c) => c.slug === f.campeonato);
  const categorias = camp ? cat.categorias.filter((k) => k.campeonato_id === camp.id) : [];
  const categ = categorias.find((k) => k.slug === f.categoria);
  const jornadas = camp ? cat.jornadas.filter((j) => j.campeonato_id === camp.id && (!categ || j.categoria_id === categ.id)) : [];
  const nombresJornadas = etiquetasJornadas(jornadas, cat);
  const anioActual = new Date().getUTCFullYear();
  const anios = [];
  for (let a = anioActual; a >= anioActual - 15; a--) anios.push(a);

  return `
      <form class="buscador${compacto ? " buscador--compacto" : ""}" id="buscar" action="/coberturas" method="get" role="search">
        ${f.orden && f.orden !== "fecha" ? `<input type="hidden" name="orden" value="${esc(f.orden)}">` : ""}
        <label class="buscador__etiqueta" for="q">Buscá tus fotos y videos</label>
        <div class="buscador__fila">
          <input class="buscador__campo" id="q" name="q" type="search" value="${esc(f.q)}" placeholder="Buscar fotos…" autocomplete="off" enterkeyhint="search">
          <button class="btn btn--primary buscador__boton" type="submit">Buscar</button>
        </div>
        <p class="buscador__ejemplos">Probá: <a href="/coberturas?q=Área+4+fecha+5">Área 4 fecha 5</a> · <a href="/coberturas?q=Paranaense">Paranaense</a> · <a href="/coberturas?q=Senior">Senior</a> · <a href="/coberturas?q=septiembre+2024">septiembre 2024</a></p>
        <details class="filtros"${f.activos > (f.q ? 1 : 0) ? " open" : ""}>
          <summary class="filtros__boton">Filtros${f.activos - (f.q ? 1 : 0) > 0 ? ` <span class="filtros__cuenta">${f.activos - (f.q ? 1 : 0)}</span>` : ""}</summary>
          <div class="filtros__panel">
            <label>Campeonato
              <select name="campeonato" data-filtro="campeonato">${opcion("", "Todos", f.campeonato)}${cat.campeonatos.map((c) => opcion(c.slug, c.nombre + (c.temporada ? " " + c.temporada : ""), f.campeonato)).join("")}</select>
            </label>
            <label>Categoría
              <select name="categoria" data-filtro="categoria"${categorias.length ? "" : " disabled"}>${opcion("", categorias.length ? "Todas" : "Elegí un campeonato", f.categoria)}${categorias.map((k) => opcion(k.slug, k.nombre, f.categoria)).join("")}</select>
            </label>
            <label>Jornada
              <select name="jornada" data-filtro="jornada"${jornadas.length ? "" : " disabled"}>${opcion("", jornadas.length ? "Todas" : "Elegí un campeonato", f.jornada)}${jornadas.map((j, i) => opcion(j.slug, nombresJornadas[i], f.jornada)).join("")}</select>
            </label>
            <label>Tipo
              <select name="tipo">${opcion("", "Todos", f.tipo)}${opcion("partido", "Partidos", f.tipo)}${opcion("jornada", "Jornadas (general)", f.tipo)}${opcion("campeonato", "Campeonatos (general)", f.tipo)}${opcion("evento", "Eventos", f.tipo)}</select>
            </label>
            <label>Año
              <select name="anio">${opcion("", "Todos", f.anio)}${anios.map((a) => opcion(a, a, f.anio)).join("")}</select>
            </label>
            <label>Mes
              <select name="mes">${opcion("", "Todos", f.mes)}${MESES.map((m, i) => opcion(i + 1, m[0].toUpperCase() + m.slice(1), f.mes)).join("")}</select>
            </label>
            <label>Jugado desde <input type="date" name="desde" value="${esc(f.desde)}"></label>
            <label>Jugado hasta <input type="date" name="hasta" value="${esc(f.hasta)}"></label>
            <label>Publicado
              <select name="publicado">${opcion("", "En cualquier momento", f.publicado)}${opcion("7", "Última semana", f.publicado)}${opcion("30", "Último mes", f.publicado)}${opcion("365", "Último año", f.publicado)}</select>
            </label>
            <div class="filtros__acciones">
              <button class="btn btn--primary" type="submit">Aplicar</button>
              <a class="btn btn--ghost" href="/coberturas">Limpiar todo</a>
            </div>
          </div>
        </details>
      </form>`;
}

function chipsArchivo(arch) {
  const anios = [...new Set(arch.map((a) => a.anio))];
  if (!anios.length) return "";
  return `<nav class="archivo-chips" aria-label="Archivo por año"><span>Archivo:</span>${anios.map((a) =>
    `<a href="/coberturas?anio=${a}">${a}</a>`).join("")}<a href="/coberturas/archivo">Ver todo →</a></nav>`;
}

export function paginaCatalogo(ctx, { f, cat, resultado, arch, origenUrl }) {
  const hayBusqueda = f.activos > 0;
  const mostrados = resultado.items.length;
  const quedan = resultado.total > mostrados;
  const siguiente = new URL(origenUrl);
  siguiente.searchParams.set("pagina", String(f.pagina + 1));

  // Orden: por fecha real del partido o evento, o lo agregado últimamente
  // (así se encuentran coberturas antiguas que se subieron hace poco).
  const urlOrden = (orden) => {
    const u = new URL(origenUrl);
    u.searchParams.delete("pagina");
    if (orden === "fecha") u.searchParams.delete("orden"); else u.searchParams.set("orden", orden);
    return u.pathname + u.search;
  };
  const selectorOrden = `<nav class="orden-chips" aria-label="Ordenar coberturas"><span>Ordenar:</span>${[
    ["fecha", "Fecha del partido o evento"], ["reciente", "Publicadas recientemente"]].map(([v, t]) =>
    `<a href="${esc(urlOrden(v))}"${f.orden === v ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav>`;

  const quitar = (...claves) => {
    const u = new URL(origenUrl);
    u.searchParams.delete("pagina");
    for (const k of claves) u.searchParams.delete(k);
    return u.pathname + (u.search || "");
  };
  const nombreDe = (lista, slug) => (lista.find((x) => x.slug === slug) || {}).nombre || slug;
  const PUBLICADO = { 7: "Publicado: última semana", 30: "Publicado: último mes", 365: "Publicado: último año" };
  const chips = [
    f.q && ["«" + f.q + "»", ["q"]],
    f.campeonato && [nombreDe(cat.campeonatos, f.campeonato), ["campeonato", "categoria", "jornada"]],
    f.categoria && [nombreDe(cat.categorias, f.categoria), ["categoria", "jornada"]],
    f.jornada && [nombreDe(cat.jornadas, f.jornada), ["jornada"]],
    f.tipo && [{ partido: "Partidos", jornada: "Jornadas", campeonato: "Generales de campeonato", evento: "Eventos" }[f.tipo], ["tipo"]],
    f.anio && [(f.mes ? MESES[f.mes - 1] + " " : "") + f.anio, ["anio", "mes"]],
    f.desde && ["Desde " + fechaCorta(f.desde), ["desde"]],
    f.hasta && ["Hasta " + fechaCorta(f.hasta), ["hasta"]],
    f.publicado && [PUBLICADO[f.publicado], ["publicado"]]
  ].filter(Boolean);
  const chipsActivos = chips.length ? `<ul class="filtros-activos" aria-label="Filtros aplicados">${chips.map(([t, k]) =>
    `<li><a href="${esc(quitar(...k))}" aria-label="Quitar filtro ${esc(t)}">${esc(t)}</a></li>`).join("")}</ul>` : "";

  const encabezado = hayBusqueda
    ? `<p class="resultados__cuenta">${resultado.total === 1 ? "1 cobertura" : esc(resultado.total) + " coberturas"}${f.q ? ` para «${esc(f.q)}»` : ""}</p>`
    : `<h2 class="cob-subtitulo">${f.orden === "reciente" ? "Publicadas recientemente" : "Últimas coberturas"}</h2>`;

  const vacio = `
      <div class="sin-resultados">
        <p class="sin-resultados__titulo">No encontramos coberturas${f.q ? ` para «${esc(f.q)}»` : " con esos filtros"}.</p>
        <ul>
          <li>Revisá cómo está escrito o probá con menos palabras (por ejemplo, solo el equipo).</li>
          <li>Quitá algún filtro: <a href="/coberturas${f.q ? "?q=" + encodeURIComponent(f.q) : ""}">buscar sin filtros</a>.</li>
          <li>Explorá el <a href="/coberturas/archivo">archivo por año y mes</a>, las <a href="/coberturas">últimas coberturas</a> o las <a href="/coberturas?orden=reciente">agregadas recientemente</a>.</li>
        </ul>
      </div>`;

  const cuerpo = `
    <section class="container pub__articulo pub__articulo--ancho catalogo">
      ${migas([{ texto: "Inicio", url: "/" }, { texto: "Coberturas" }])}
      <h1 class="pub__titulo">Coberturas</h1>
      <p class="pub__bajada">Fotos y videos de todos los partidos y eventos que cubrimos, recientes y del archivo.</p>
      ${formularioBusqueda(f, cat)}
      ${hayBusqueda ? "" : chipsArchivo(arch)}
      <div class="resultados" aria-live="polite">
        ${encabezado}
        ${chipsActivos}
        ${mostrados ? selectorOrden : ""}
        ${mostrados ? `<div class="tarjetas" id="tarjetas">${resultado.items.map((t, i) => tarjeta(t, { cargaInmediata: i < 3 })).join("")}</div>` : vacio}
        ${quedan ? `<p class="ver-mas"><a class="btn btn--ghost" id="verMas" href="${esc(siguiente.pathname + siguiente.search)}" data-pagina="${f.pagina}">Ver más</a></p>` : ""}
      </div>
      ${hayBusqueda ? chipsArchivo(arch) : ""}
    </section>`;

  return documento({
    ctx, titulo: f.q ? "Buscar: " + f.q : "Coberturas",
    descripcion: "Fotos y videos de partidos de futsal y fútbol de Ciudad del Este y Alto Paraná: buscá por equipo, campeonato, categoría, jornada o fecha.",
    tipo: "website", cuerpo, noindex: hayBusqueda || esPrueba(ctx), estado: 200,
    canonica: new URL(ctx.request.url).origin + "/coberturas"
  });
}

/* ---------- Archivo por año y mes ---------- */

export function paginaArchivo(ctx, arch) {
  const porAnio = {};
  for (const a of arch) (porAnio[a.anio] = porAnio[a.anio] || []).push(a);
  const anios = Object.keys(porAnio).sort((a, b) => b - a);
  const cuerpo = `
    <section class="container pub__articulo pub__articulo--ancho">
      ${migas([{ texto: "Inicio", url: "/" }, { texto: "Coberturas", url: "/coberturas" }, { texto: "Archivo" }])}
      <h1 class="pub__titulo">Archivo de coberturas</h1>
      <p class="pub__bajada">Elegí el año y el mes del partido. También podés <a href="/coberturas">buscar directamente</a>.</p>
      ${anios.length ? anios.map((a) => `
      <section class="archivo-anio">
        <h2 class="cob-subtitulo"><a href="/coberturas?anio=${a}">${a}</a> <span>(${porAnio[a].reduce((s, m) => s + Number(m.cantidad), 0)})</span></h2>
        <ul class="archivo-meses">${porAnio[a].map((m) => `<li><a href="/coberturas?anio=${a}&amp;mes=${m.mes}">${esc(MESES[m.mes - 1][0].toUpperCase() + MESES[m.mes - 1].slice(1))} <span>${esc(m.cantidad)}</span></a></li>`).join("")}</ul>
      </section>`).join("") : `<p class="pub__vacio">Todavía no hay coberturas publicadas.</p>`}
    </section>`;
  return documento({ ctx, titulo: "Archivo de coberturas", descripcion: "Coberturas deportivas por año y mes.", tipo: "website", cuerpo, noindex: esPrueba(ctx), estado: 200 });
}

/* ---------- Jornada ---------- */

export function paginaJornada(ctx, d) {
  const { jornada, campeonato, categoria, partidos, generales } = d;
  const pasos = [{ texto: "Inicio", url: "/" }, { texto: "Coberturas", url: "/coberturas" }];
  if (campeonato) pasos.push({ texto: campeonato.nombre, url: rutaCampeonato(campeonato) });
  if (campeonato && categoria) pasos.push({ texto: categoria.nombre, url: rutaCategoria(campeonato, categoria) });
  pasos.push({ texto: jornada.nombre });
  const titulo = [campeonato && campeonato.nombre, categoria && categoria.nombre, jornada.nombre].filter(Boolean).join(" · ");
  const portada = (generales.find((g) => g.imagen) || (partidos.find((p) => p.cobertura && p.cobertura.imagen) || {}).cobertura || {}).imagenAlternativa;

  const lista = partidos.length ? `
      <ol class="partidos">${partidos.map((p, i) => {
        const c = p.cobertura;
        const goles = p.goles_local != null && p.goles_visitante != null;
        const datos = [p.fecha && fechaCorta(p.fecha), p.hora && String(p.hora).slice(0, 5), p.lugar, p.fase].filter(Boolean).map(esc).join(" · ");
        const contenido = `
            <span class="partido__numero">Partido ${i + 1}</span>
            <span class="partido__equipos">${esc(p.equipo_local)} <strong>${goles ? esc(p.goles_local) + " – " + esc(p.goles_visitante) : "vs"}</strong> ${esc(p.equipo_visitante)}</span>
            ${datos ? `<span class="partido__datos">${datos}</span>` : ""}
            ${c ? indicadores(c) : '<span class="ind ind--prep">Cobertura próximamente</span>'}`;
        return c
          ? `<li class="partido"><a class="partido__enlace" href="/coberturas/${esc(c.slug)}">${c.imagen ? `<img src="${esc(c.imagen)}" data-alternativa="${esc(c.imagenAlternativa || "")}" alt="" loading="lazy" class="partido__img">` : ""}<span class="partido__texto">${contenido}</span></a></li>`
          : `<li class="partido partido--sin"><span class="partido__texto">${contenido}</span></li>`;
      }).join("")}
      </ol>` : `<p class="pub__vacio">Todavía no hay partidos cargados en esta jornada.</p>`;

  const cuerpo = `
    <section class="container pub__articulo pub__articulo--ancho">
      ${migas(pasos)}
      <p class="eyebrow">Jornada</p>
      <h1 class="pub__titulo">${esc(titulo)}</h1>
      ${jornada.fecha ? `<p class="pub__meta">${esc(fechaLegible(jornada.fecha))}</p>` : ""}
      ${botonesCompartir(titulo)}
      ${generales.length ? `<h2 class="cob-subtitulo">Cobertura general</h2><div class="tarjetas">${generales.map((t) => tarjeta(t)).join("")}</div>` : ""}
      <h2 class="cob-subtitulo">Partidos</h2>
      ${lista}
    </section>`;
  return documento({
    ctx, titulo, descripcion: "Fotos y videos de " + titulo + (jornada.fecha ? " (" + fechaLegible(jornada.fecha) + ")" : ""),
    imagen: portada, tipo: "website", cuerpo, noindex: esPrueba(ctx), estado: 200
  });
}

/* ---------- Campeonato / categoría ---------- */

export function paginaCampeonato(ctx, d) {
  const { campeonato, categoria, categorias, jornadas, recientes, noticias = [], videos = [] } = d;
  const pasos = [{ texto: "Inicio", url: "/" }, { texto: "Coberturas", url: "/coberturas" }];
  pasos.push(categoria ? { texto: campeonato.nombre, url: rutaCampeonato(campeonato) } : { texto: campeonato.nombre });
  if (categoria) pasos.push({ texto: categoria.nombre });
  const titulo = campeonato.nombre + (categoria ? " · " + categoria.nombre : "");
  const filtro = "/coberturas?campeonato=" + encodeURIComponent(campeonato.slug) + (categoria ? "&categoria=" + encodeURIComponent(categoria.slug) : "");

  const bloquesJornadas = (() => {
    if (!jornadas.length) return "";
    const grupos = {};
    for (const j of jornadas) (grupos[j.categoria_id || ""] = grupos[j.categoria_id || ""] || []).push(j);
    return `<h2 class="cob-subtitulo">Jornadas</h2>` + Object.entries(grupos).map(([catId, js]) => {
      const k = categorias.find((x) => x.id === catId);
      return `<div class="jornadas-grupo">${!categoria && k ? `<h3>${esc(k.nombre)}</h3>` : ""}<ul class="chips">${js.map((j) =>
        `<li><a href="${esc(rutaJornada(j))}">${esc(j.nombre)}${j.fecha ? ` <span>${esc(fechaCorta(j.fecha))}</span>` : ""}</a></li>`).join("")}</ul></div>`;
    }).join("");
  })();

  // Buscador propio: busca solo dentro de este campeonato (o categoría)
  const buscadorPropio = `
      <form class="buscador buscador--compacto buscador--campeonato" action="/coberturas" method="get" role="search">
        <input type="hidden" name="campeonato" value="${esc(campeonato.slug)}">
        ${categoria ? `<input type="hidden" name="categoria" value="${esc(categoria.slug)}">` : ""}
        <label class="buscador__etiqueta" for="qCamp">Buscá fotos de ${esc(titulo)}</label>
        <div class="buscador__fila">
          <input class="buscador__campo" id="qCamp" name="q" type="search" placeholder="Buscar fotos…" autocomplete="off" enterkeyhint="search">
          <button class="btn btn--primary buscador__boton" type="submit">Buscar</button>
        </div>
      </form>`;

  const cuerpo = `
    <section class="container pub__articulo pub__articulo--ancho campeonato">
      ${migas(pasos)}
      <p class="eyebrow">${categoria ? "Categoría" : "Campeonato"}</p>
      <h1 class="pub__titulo">${esc(titulo)}</h1>
      ${campeonato.temporada ? `<p class="pub__meta">Temporada ${esc(campeonato.temporada)}</p>` : ""}
      ${!categoria && campeonato.descripcion ? `<p class="pub__bajada">${esc(campeonato.descripcion)}</p>` : ""}
      ${buscadorPropio}
      ${!categoria && categorias.length ? `<h2 class="cob-subtitulo">Categorías</h2><ul class="chips">${categorias.map((k) => `<li><a href="${esc(rutaCategoria(campeonato, k))}">${esc(k.nombre)}</a></li>`).join("")}</ul>` : ""}
      <h2 class="cob-subtitulo">Últimas coberturas</h2>
      ${recientes.items.length ? `<div class="tarjetas">${recientes.items.map((t, i) => tarjeta(t, { cargaInmediata: i < 3 })).join("")}</div>` : `<p class="pub__vacio">Todavía no hay coberturas publicadas.</p>`}
      ${recientes.total > recientes.items.length ? `<p class="ver-mas"><a class="btn btn--ghost" href="${esc(filtro)}">Ver las ${esc(recientes.total)} coberturas</a></p>` : ""}
      ${noticias.length ? `<h2 class="cob-subtitulo">Noticias de ${esc(campeonato.nombre)}</h2>
      <div class="noticias">${noticias.map((n) => tarjetaNoticia(n)).join("")}</div>` : ""}
      ${videos.length ? `<h2 class="cob-subtitulo">Videos</h2>
      <div class="tarjetas tarjetas--videos">${videos.map((v) => tarjetaVideo({ video: v.id, ruta: v.ruta, titulo: v.titulo, campeonato: v.categoria, fecha: v.fecha })).join("")}</div>` : ""}
      ${bloquesJornadas}
    </section>`;
  return documento({ ctx, titulo, descripcion: "Fotos y videos de " + titulo + " en La Red Deportiva TV, Ciudad del Este.", tipo: "website", cuerpo, noindex: esPrueba(ctx), estado: 200 });
}

/* ---------- Noticias ---------- */

function avisoPrueba(item) {
  return item && item.prueba
    ? '<p class="pub__aviso" role="note">Contenido de prueba: esta página sirve para comprobar la nueva dirección y la vista previa al compartir.</p>'
    : "";
}

export function paginaNoticia(ctx, n) {
  const meta = [fechaLegible(n.fecha), n.campeonato, n.categoria, n.partido].filter(Boolean).map(esc).join(" · ");
  const cuerpo = `
    <article class="container pub__articulo">
      ${migas([{ texto: "Inicio", url: "/" }, { texto: "Noticias", url: "/noticias" }, { texto: n.titulo }])}
      ${avisoPrueba(n)}
      <p class="eyebrow">Noticia</p>
      <h1 class="pub__titulo">${esc(n.titulo)}</h1>
      ${meta ? `<p class="pub__meta">${meta}</p>` : ""}
      ${n.descripcion ? `<p class="pub__bajada">${esc(n.descripcion)}</p>` : ""}
      ${botonesCompartir(n.titulo)}
      ${n.portada ? `<figure class="pub__portada"><img src="${esc(n.portada)}" alt="${esc(n.portada_alt || n.titulo)}" fetchpriority="high"></figure>` : ""}
      <div class="pub__contenido">
${parrafos(n.contenido)}
      </div>
      ${botonesCompartir(n.titulo)}
    </article>
    ${n.coberturas && n.coberturas.length ? `<section class="container pub__articulo pub__articulo--ancho" aria-label="Coberturas de ${esc(n.campeonato)}">
      <h2 class="cob-subtitulo">Fotos de ${esc(n.campeonato)}</h2>
      <div class="tarjetas">${n.coberturas.map((t) => tarjeta(t)).join("")}</div>
      ${n.campeonatoSlug ? `<p class="ver-mas"><a class="link-arrow" href="/campeonatos/${esc(n.campeonatoSlug)}">Todo sobre ${esc(n.campeonato)}</a></p>` : ""}
    </section>` : ""}
    ${n.mas && n.mas.length ? `<section class="container pub__articulo pub__articulo--ancho noticias-mas" aria-label="Más noticias">
      <h2 class="cob-subtitulo">${n.masDelCampeonato ? "Más noticias de " + esc(n.campeonato) : "Más noticias"}</h2>
      <div class="noticias">${n.mas.map((m) => tarjetaNoticia(m)).join("")}</div>
      <p class="ver-mas"><a class="link-arrow" href="/noticias">Ver todas las noticias</a></p>
    </section>` : ""}`;
  return documento({
    ctx, titulo: n.titulo, descripcion: n.descripcion || n.contenido,
    // Sin foto propia: una foto de su campeonato (nunca el logo genérico si hay otra opción)
    imagen: n.portada || (n.coberturas && n.coberturas[0] && n.coberturas[0].imagenAlternativa) || null,
    imagenAlt: n.portada_alt, tipo: "article", cuerpo, noindex: esPrueba(ctx, n), estado: 200, extraJs: ["/js/cobertura.js"],
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "NewsArticle",
      headline: recortar(n.titulo, 110),
      description: recortar(n.descripcion || n.contenido, 200) || undefined,
      image: n.portada ? [n.portada] : undefined,
      datePublished: n.publicado_en || undefined,
      dateModified: n.actualizado_en || n.publicado_en || undefined,
      inLanguage: "es-PY",
      mainEntityOfPage: new URL(ctx.request.url).origin + "/noticias/" + n.slug,
      author: { "@type": "Organization", name: SITIO, url: new URL(ctx.request.url).origin + "/" },
      publisher: {
        "@type": "NewsMediaOrganization", name: SITIO,
        logo: { "@type": "ImageObject", url: new URL(ctx.request.url).origin + "/assets/img/logo/logo-reddeportivatv.jpg" }
      }
    }
  });
}

/* ---------- Errores ---------- */

export function paginaNoEncontrada(ctx) {
  const cuerpo = `
    <section class="container pub__articulo pub__estado">
      <p class="eyebrow">Error 404</p>
      <h1 class="pub__titulo">No encontramos esta publicación</h1>
      <p class="pub__bajada">Puede que se haya movido o que todavía no esté publicada.</p>
      ${formularioBusqueda({ q: "", campeonato: "", categoria: "", jornada: "", tipo: "", anio: "", mes: "", desde: "", hasta: "", activos: 0 }, { campeonatos: [], categorias: [], jornadas: [] }, { compacto: true })}
      <a class="btn btn--primary" href="/coberturas">Ver todas las coberturas</a>
    </section>`;
  return documento({ ctx, titulo: "Publicación no encontrada", descripcion: "", tipo: "website", cuerpo, noindex: true, estado: 404 });
}

export function paginaError(ctx) {
  const cuerpo = `
    <section class="container pub__articulo pub__estado">
      <p class="eyebrow">Momento</p>
      <h1 class="pub__titulo">No pudimos cargar esta página</h1>
      <p class="pub__bajada">Probá de nuevo en unos minutos. El resto de la web funciona con normalidad.</p>
      <a class="btn btn--primary" href="/">Ir al inicio</a>
    </section>`;
  return documento({ ctx, titulo: "Página no disponible", descripcion: "", tipo: "website", cuerpo, noindex: true, estado: 503 });
}

/* =========================================================
   Cobertura del día: /dias/<slug>
   Todos los partidos de un campeonato en una fecha real, por categoría →
   jornada → orden de encuentro, con el video resumen general arriba.
   Cada partido conserva su galería, su resultado y su enlace para compartir.
   ========================================================= */

const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
function fechaConDia(fecha) {
  const l = fechaLegible(fecha);
  if (!l) return "";
  return DIAS_SEMANA[new Date(String(fecha).slice(0, 10) + "T00:00:00Z").getUTCDay()] + " " + l;
}

function partidoDelDia(t, i) {
  const p = t.partido;
  const goles = p && p.goles_local != null && p.goles_visitante != null;
  const equipos = p
    ? `${esc(p.equipo_local)} <strong>${goles ? esc(p.goles_local) + " – " + esc(p.goles_visitante) : "vs"}</strong> ${esc(p.equipo_visitante)}`
    : esc(t.titulo);
  const datos = p ? [p.fase, p.lugar].filter(Boolean).map(esc).join(" · ") : "";
  return `<li class="partido"><a class="partido__enlace" href="/coberturas/${esc(t.slug)}">${t.imagen
    ? `<img src="${esc(t.imagen)}" data-alternativa="${esc(t.imagenAlternativa || "")}" alt="" loading="lazy" decoding="async" class="partido__img">` : ""}<span class="partido__texto">
            <span class="partido__numero">Partido ${i + 1}${t.hora ? " · " + esc(t.hora) : ""}</span>
            <span class="partido__equipos">${equipos}</span>
            ${datos ? `<span class="partido__datos">${datos}</span>` : ""}
            ${indicadores(t, { partidoDelDia: true })}</span></a></li>`;
}

export function paginaDia(ctx, d) {
  const camp = d.campeonato;
  const nombre = camp ? camp.nombre : "Cobertura del día";
  const pasos = [{ texto: "Inicio", url: "/" }, { texto: "Coberturas", url: "/coberturas" }];
  if (camp) pasos.push({ texto: camp.nombre, url: rutaCampeonato(camp) });
  pasos.push({ texto: fechaCorta(d.fecha) });

  const video = d.video
    ? bloqueVideo(d.video, nombre + " · " + fechaLegible(d.fecha), "Video resumen del día")
    : avisoContenido(AVISO_VIDEO_DIA[d.estadoVideo], "video");

  const nombresCategorias = d.categorias.map((c) => c.categoria && c.categoria.nombre).filter(Boolean);
  const meta = [fechaConDia(d.fecha), d.totalPartidos ? d.totalPartidos + (d.totalPartidos === 1 ? " partido" : " partidos") : "", nombresCategorias.join(" · ")]
    .filter(Boolean).map(esc).join(" · ");

  const bloques = d.categorias.map((c) => {
    const total = c.jornadas.reduce((n, j) => n + j.partidos.length, 0);
    const titulo = c.categoria ? c.categoria.nombre : (d.categorias.length > 1 ? "Sin categoría" : "Partidos");
    return `<section class="dia__categoria" aria-label="${esc(titulo)}">
        <h2 class="cob-subtitulo">${esc(titulo)} <span>(${total})</span></h2>
        ${c.jornadas.map((j) => `${j.jornada ? `<h3 class="dia__jornada">${esc(j.jornada.nombre)}</h3>` : ""}
        <ol class="partidos">${j.partidos.map(partidoDelDia).join("")}</ol>`).join("")}
      </section>`;
  }).join("");

  const generales = d.generales.length
    ? `<section aria-label="Cobertura general"><h2 class="cob-subtitulo">Cobertura general</h2><div class="tarjetas">${d.generales.map((t) => tarjeta(t)).join("")}</div></section>` : "";

  const cuerpo = `
    <article class="container pub__articulo pub__articulo--ancho cob dia">
      ${migas(pasos)}
      <p class="eyebrow">Cobertura del día</p>
      <h1 class="pub__titulo">${esc(nombre)}</h1>
      ${meta ? `<p class="pub__meta">${meta}</p>` : ""}
      ${d.descripcion ? `<p class="pub__bajada">${esc(d.descripcion)}</p>` : ""}
      ${botonesCompartir(nombre + " · " + fechaLegible(d.fecha))}
      ${video}
      ${generales}
      ${bloques || (d.video || generales ? "" : `<p class="pub__vacio">Las fotos de los partidos van a estar disponibles pronto.</p>`)}
      <p class="cob-volver">${camp ? `<a class="link-arrow" href="${esc(rutaCampeonato(camp))}">Más de ${esc(camp.nombre)}</a>` : ""}<a class="link-arrow" href="/coberturas">Todas las coberturas</a></p>
    </article>`;

  return documento({
    ctx, titulo: nombre + " · " + fechaLegible(d.fecha),
    descripcion: d.descripcion || `Fotos${d.video ? " y video resumen" : ""} de ${nombre}, ${fechaConDia(d.fecha)}${d.totalPartidos ? ": " + d.totalPartidos + (d.totalPartidos === 1 ? " partido" : " partidos") : ""}.`,
    imagen: d.imagen, tipo: "article", cuerpo, noindex: esPrueba(ctx), estado: 200, extraJs: ["/js/cobertura.js"]
  });
}

/* =========================================================
   Noticias: tarjeta, listado y "más noticias"
   ========================================================= */

export function tarjetaNoticia(n, { cargaInmediata = false } = {}) {
  return `
      <article class="noticia">
        <a class="noticia__enlace" href="/noticias/${esc(n.slug)}">
          <div class="noticia__media">
            ${n.imagen
              ? `<img src="${esc(n.imagen)}" alt="${esc(n.imagenAlt)}" loading="${cargaInmediata ? "eager" : "lazy"}" decoding="async">`
              : `<span class="tarjeta__sin-imagen" aria-hidden="true">TV</span>`}
          </div>
          <div class="noticia__cuerpo">
            <p class="noticia__fecha">${n.fecha ? `<time datetime="${esc(n.fecha)}">${esc(fechaLegible(n.fecha))}</time>` : ""}${n.campeonato ? ` · ${esc(n.campeonato)}` : ""}</p>
            <h3 class="noticia__titulo">${esc(n.titulo)}</h3>
            ${n.descripcion ? `<p class="noticia__texto">${esc(n.descripcion)}</p>` : ""}
            <span class="noticia__mas">Leer noticia</span>
          </div>
        </a>
      </article>`;
}

export function paginaNoticias(ctx, { items, total, pagina, origenUrl }) {
  const quedan = total > items.length;
  const siguiente = new URL(origenUrl);
  siguiente.searchParams.set("pagina", String(pagina + 1));
  const cuerpo = `
    <section class="container pub__articulo pub__articulo--ancho noticias-pagina">
      ${migas([{ texto: "Inicio", url: "/" }, { texto: "Noticias" }])}
      <h1 class="pub__titulo">Noticias</h1>
      <p class="pub__bajada">Lo último de los torneos que seguimos: resultados, crónicas y novedades.</p>
      ${items.length
        ? `<div class="noticias" id="noticias">${items.map((n, i) => tarjetaNoticia(n, { cargaInmediata: i < 2 })).join("")}</div>`
        : `<div class="sin-resultados">
            <p class="sin-resultados__titulo">Todavía no hay noticias publicadas.</p>
            <ul><li>Mirá las <a href="/coberturas">coberturas</a> de los últimos partidos.</li></ul>
          </div>`}
      ${quedan ? `<p class="ver-mas"><a class="btn btn--ghost" id="verMas" href="${esc(siguiente.pathname + siguiente.search)}" data-pagina="${pagina}" data-api="/api/noticias" data-destino="noticias">Ver más noticias</a></p>` : ""}
    </section>`;
  return documento({
    ctx, titulo: "Noticias",
    descripcion: "Noticias de futsal y fútbol de salón: resultados, crónicas y novedades de los torneos de Ciudad del Este y Alto Paraná que cubre La Red Deportiva TV.",
    tipo: "website", cuerpo, noindex: esPrueba(ctx), estado: 200,
    canonica: new URL(ctx.request.url).origin + "/noticias"
  });
}
