/* =========================================================
   Portada (/) — completa el index.html estático con datos reales:
   - imagen principal: la portada de la última cobertura publicada;
   - accesos rápidos del buscador (campeonatos con coberturas);
   - noticias, últimas coberturas y campeonatos.
   Cada bloque está entre marcas <!--PORTADA:X-->…<!--/PORTADA:X--> en
   index.html; si la base no responde, queda el contenido fijo de siempre.
   Las piezas se guardan 60 s en la caché de Cloudflare (pocas consultas a
   Supabase aunque haya muchas visitas).
   ========================================================= */
import { catalogos, buscar, listarNoticias, campeonatosPortada, partidosConFotos, configSupabase } from "./_lib/datos.js";
import { esc, tarjeta, tarjetaNoticia, fechaLegible, icono } from "./_lib/plantilla.js";

const SEGUNDOS = 60;

function fechaCorta(fecha) {
  const l = fechaLegible(fecha);
  return l ? l.replace(/ de (\w{3})\w* de /, " $1 ") : "";
}

/* Resultado de un partido: «El Barrio 3 – 2 La Blanca» (o «vs» si no hay goles cargados). */
function marcadorPartido(p) {
  const goles = p.golesLocal != null && p.golesVisitante != null;
  return `<div class="partido-c" aria-label="Resultado">
          <span class="partido-c__equipo">${esc(p.local)}</span>
          <span class="partido-c__goles">${goles ? esc(p.golesLocal) + "<i>–</i>" + esc(p.golesVisitante) : "vs"}${goles ? "<small>Final</small>" : ""}</span>
          <span class="partido-c__equipo partido-c__equipo--der">${esc(p.visitante)}</span>
        </div>`;
}

/* Cobertura destacada: la foto completa (sin recortes), el resultado si es un solo partido
   y un botón grande a las fotos. */
function hero(t, partidos) {
  if (!t || !t.imagen) return null;
  const ruta = t.esDia ? t.ruta : "/coberturas/" + t.slug;
  const titulo = t.esDia ? t.campeonato : t.titulo;
  const unPartido = t.esDia
    ? (t.partidos === 1 ? partidos.find((p) => p.fecha === t.fecha && p.campeonato === t.campeonato) : null)
    : partidos.find((p) => p.slug === t.slug);
  const detalle = t.esDia
    ? [t.categorias.join(", "), t.partidos > 1 ? t.partidos + " partidos" : ""].filter(Boolean).join(" · ")
    : [t.campeonato !== t.titulo ? t.campeonato : "", t.categoria].filter(Boolean).join(" · ");
  const grande = t.imagenAlternativa || t.imagen;
  const boton = unPartido && unPartido.fotos > 1 ? `Ver las ${unPartido.fotos} fotos` : "Ver las fotos";
  return `
      <article class="destacado" id="inicio" aria-labelledby="portada-titulo">
        <a class="destacado__foto" href="${esc(ruta)}" tabindex="-1" aria-hidden="true">
          <img src="${esc(grande)}" srcset="${esc(t.imagen)} 640w, ${esc(grande)} 2048w" sizes="(min-width: 1180px) 62vw, 100vw" alt="" fetchpriority="high" decoding="async"
               data-alternativa="assets/img/fotos/futbol-duelo-1600.jpg">
        </a>
        ${unPartido ? marcadorPartido(unPartido) : ""}
        <div class="destacado__info">
          <p class="destacado__etiqueta">Última cobertura${t.fecha ? `, <time datetime="${esc(t.fecha)}">${esc(fechaLegible(t.fecha))}</time>` : ""}</p>
          <h2 class="destacado__titulo" id="portada-titulo"><a href="${esc(ruta)}">${esc(titulo)}</a></h2>
          ${detalle ? `<p class="destacado__detalle">${esc(detalle)}</p>` : ""}
          <a class="btn btn--primary destacado__boton" href="${esc(ruta)}">${icono("fotos")}${boton}</a>
        </div>
      </article>`;
}

/* Botones de campeonatos arriba de la portada */
function atajos(camps) {
  if (!camps.length) return "";
  return `<nav class="chips-camp" aria-label="Campeonatos"><a class="chips-camp__todo" href="/coberturas">Todas las fotos</a>${camps.slice(0, 6).map((c) =>
    `<a href="/campeonatos/${esc(c.slug)}">${icono("campeonatos")}${esc(c.nombre)}</a>`).join("")}</nav>`;
}

/* Columna lateral: campeonatos con su última foto y cantidad de coberturas */
function campeonatos(camps) {
  if (!camps.length) return null;
  return `<div class="lista-camp" id="champsGrid" data-servidor="1">${camps.map((c) => `
          <a class="lista-camp__item" href="/campeonatos/${esc(c.slug)}">
            <span class="lista-camp__foto">${c.imagen
              ? `<img src="${esc(c.imagen)}" data-alternativa="${esc(c.imagenAlternativa || "")}" alt="" loading="lazy" decoding="async">`
              : icono("campeonatos")}</span>
            <span class="lista-camp__texto"><strong>${esc(c.nombre)}</strong><span>${c.cantidad} ${c.cantidad === 1 ? "cobertura" : "coberturas"}${c.temporada ? ", " + esc(c.temporada) : ""}</span></span>
          </a>`).join("")}
        </div>`;
}

/* Columna lateral: últimos partidos con fotos y su resultado */
function partidosLateral(lista) {
  if (!lista.length) return null;
  return `<div class="resultados-c" id="partidosLista">${lista.map((p) => {
    const goles = p.golesLocal != null && p.golesVisitante != null;
    const gl = goles ? Number(p.golesLocal) : null, gv = goles ? Number(p.golesVisitante) : null;
    const clase = (a, b) => (goles && a < b ? " resultado-c__fila--pierde" : "");
    return `
          <a class="resultado-c" href="/coberturas/${esc(p.slug)}">
            <span class="resultado-c__torneo">${esc([p.campeonato, p.categoria].filter(Boolean).join(", "))}${p.fecha ? `, ${esc(fechaCorta(p.fecha))}` : ""}</span>
            <span class="resultado-c__fila${clase(gl, gv)}"><span>${esc(p.local)}</span><b>${goles ? esc(gl) : ""}</b></span>
            <span class="resultado-c__fila${clase(gv, gl)}"><span>${esc(p.visitante)}</span><b>${goles ? esc(gv) : ""}</b></span>
            ${p.fotos ? `<span class="resultado-c__fotos">${icono("fotos")}${p.fotos} ${p.fotos === 1 ? "foto" : "fotos"}</span>` : ""}
          </a>`;
  }).join("")}
        </div>`;
}

async function piezas(ctx) {
  if (!configSupabase(ctx.env)) return null;
  const cat = await catalogos(ctx);
  const [ultima, cobs, notis, camps, partidos] = await Promise.all([
    buscar(ctx, cat, { p_orden: "reciente" }, { limite: 1 }).catch(() => null),
    buscar(ctx, cat, { p_orden: "fecha" }, { limite: 8 }).catch(() => null),
    listarNoticias(ctx, { limite: 4 }).catch(() => null),
    campeonatosPortada(ctx, cat).catch(() => []),
    partidosConFotos(ctx, cat, 5).catch(() => [])
  ]);
  return {
    HERO: ultima && ultima.items[0] ? hero(ultima.items[0], partidos) : null,
    ATAJOS: atajos(camps),
    NOTICIAS: notis && notis.items.length
      ? `<div class="noticias noticias--portada" id="noticiasGrid" data-servidor="1" data-cantidad="${notis.items.length}">${notis.items.map((n, i) => tarjetaNoticia(n, { cargaInmediata: i === 0 })).join("")}</div>`
      : null,
    COBERTURAS: cobs && cobs.items.length
      ? `<div class="tarjetas tarjetas--portada" id="galleryGrid" data-servidor="1">${cobs.items.map((t) => tarjeta(t)).join("")}</div>`
      : null,
    CAMPEONATOS: campeonatos(camps),
    PARTIDOS: partidosLateral(partidos)
  };
}

async function piezasConCache(ctx) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const clave = new Request(new URL(ctx.request.url).origin + "/__portada-v4", { method: "GET" });
  if (cache) {
    try {
      const g = await cache.match(clave);
      if (g) return await g.json();
    } catch (_) { /* sin caché */ }
  }
  const p = await piezas(ctx);
  if (p && cache) {
    const r = new Response(JSON.stringify(p), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + SEGUNDOS } });
    ctx.waitUntil(cache.put(clave, r).catch(() => {}));
  }
  return p;
}

function reemplazar(html, marca, contenido) {
  const a = "<!--PORTADA:" + marca + "-->";
  const b = "<!--/PORTADA:" + marca + "-->";
  const i = html.indexOf(a);
  const j = html.indexOf(b);
  if (i < 0 || j < i) return html;
  return html.slice(0, i) + contenido + html.slice(j + b.length);
}

export async function onRequestGet(ctx) {
  const resp = await ctx.next();
  if (resp.status !== 200 || !String(resp.headers.get("Content-Type") || "").includes("text/html")) return resp;
  let html = await resp.text();
  try {
    const p = await piezasConCache(ctx);
    if (p) {
      if (p.NOTICIAS) html = html.replace('id="ultimas-noticias" aria-labelledby="news-title" hidden', 'id="ultimas-noticias" aria-labelledby="news-title"');
      if (p.PARTIDOS) html = html.replace('id="partidos" aria-labelledby="partidos-titulo" hidden', 'id="partidos" aria-labelledby="partidos-titulo"');
      for (const [marca, contenido] of Object.entries(p)) if (contenido) html = reemplazar(html, marca, contenido);
    }
  } catch (e) {
    console.error("portada:", e.message);
  }
  const h = new Headers(resp.headers);
  h.set("Content-Type", "text/html; charset=utf-8");
  h.set("Cache-Control", "public, max-age=60");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("X-Frame-Options", "SAMEORIGIN");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  h.delete("Content-Length");
  h.delete("ETag");
  // Las versiones de prueba (*.pages.dev) nunca se indexan.
  if (new URL(ctx.request.url).hostname.endsWith(".pages.dev")) h.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(html, { status: 200, headers: h });
}
