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
import { catalogos, buscar, listarNoticias, campeonatosPortada, configSupabase } from "./_lib/datos.js";
import { esc, tarjeta, tarjetaNoticia, fechaLegible, balizaAnaliticas } from "./_lib/plantilla.js";

const SEGUNDOS = 60;

function hero(t) {
  if (!t || !t.imagen) return null;
  const ruta = t.esDia ? t.ruta : "/coberturas/" + t.slug;
  const titulo = t.esDia ? t.campeonato : t.titulo;
  const detalle = t.esDia
    ? [t.categorias.join(" · "), t.partidos ? t.partidos + (t.partidos === 1 ? " partido" : " partidos") : ""].filter(Boolean).join(" — ")
    : [t.campeonato !== t.titulo ? t.campeonato : "", t.categoria].filter(Boolean).join(" · ");
  const grande = t.imagenAlternativa || t.imagen;
  return `
    <section class="portada portada--cobertura" id="inicio" aria-labelledby="portada-titulo">
      <div class="container portada__marco">
      <a class="portada__foto" href="${esc(ruta)}" tabindex="-1" aria-hidden="true">
        <img src="${esc(grande)}" srcset="${esc(t.imagen)} 640w, ${esc(grande)} 2048w" sizes="(min-width: 900px) 60vw, 100vw" alt="" fetchpriority="high" decoding="async"
             data-alternativa="assets/img/fotos/futbol-duelo-1600.jpg">
      </a>
      <div class="portada__texto">
        <p class="portada__placa">Última cobertura${t.fecha ? ` · <time datetime="${esc(t.fecha)}">${esc(fechaLegible(t.fecha))}</time>` : ""}</p>
        <h2 class="portada__titulo" id="portada-titulo"><a href="${esc(ruta)}">${esc(titulo)}</a></h2>
        ${detalle ? `<p class="portada__meta">${esc(detalle)}</p>` : ""}
        <a class="btn btn--primary portada__boton" href="${esc(ruta)}">Ver las fotos</a>
      </div>
      </div>
    </section>`;
}

function atajos(camps) {
  if (!camps.length) return "";
  return `<nav class="atajos" aria-label="Campeonatos"><span>Campeonatos:</span>${camps.slice(0, 5).map((c) =>
    `<a href="/campeonatos/${esc(c.slug)}">${esc(c.nombre)}</a>`).join("")}</nav>`;
}

function campeonatos(camps) {
  if (!camps.length) return null;
  return `<div class="campeonatos-inicio" data-servidor="1">${camps.map((c) => `
      <a class="campeonato-inicio" href="/campeonatos/${esc(c.slug)}">
        <span class="campeonato-inicio__foto">${c.imagen
          ? `<img src="${esc(c.imagen)}" data-alternativa="${esc(c.imagenAlternativa || "")}" alt="" loading="lazy" decoding="async">`
          : `<span class="tarjeta__sin-imagen" aria-hidden="true">TV</span>`}</span>
        <span class="campeonato-inicio__texto">
          <strong>${esc(c.nombre)}</strong>
          <span>${c.cantidad} ${c.cantidad === 1 ? "cobertura" : "coberturas"}${c.temporada ? " · " + esc(c.temporada) : ""}</span>
        </span>
      </a>`).join("")}
    </div>`;
}

async function piezas(ctx) {
  if (!configSupabase(ctx.env)) return null;
  const cat = await catalogos(ctx);
  const [ultima, cobs, notis, camps] = await Promise.all([
    buscar(ctx, cat, { p_orden: "reciente" }, { limite: 1 }).catch(() => null),
    buscar(ctx, cat, { p_orden: "fecha" }, { limite: 8 }).catch(() => null),
    listarNoticias(ctx, { limite: 4 }).catch(() => null),
    campeonatosPortada(ctx, cat).catch(() => [])
  ]);
  return {
    HERO: ultima && ultima.items[0] ? hero(ultima.items[0]) : null,
    ATAJOS: atajos(camps),
    NOTICIAS: notis && notis.items.length
      ? `<div class="noticias noticias--portada" id="noticiasGrid" data-servidor="1" data-cantidad="${notis.items.length}">${notis.items.map((n, i) => tarjetaNoticia(n, { cargaInmediata: i === 0 })).join("")}</div>`
      : null,
    COBERTURAS: cobs && cobs.items.length
      ? `<div class="tarjetas tarjetas--portada" id="galleryGrid" data-servidor="1">${cobs.items.map((t) => tarjeta(t)).join("")}</div>`
      : null,
    CAMPEONATOS: campeonatos(camps)
  };
}

async function piezasConCache(ctx) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const clave = new Request(new URL(ctx.request.url).origin + "/__portada-v3", { method: "GET" });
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
      for (const [marca, contenido] of Object.entries(p)) if (contenido) html = reemplazar(html, marca, contenido);
    }
  } catch (e) {
    console.error("portada:", e.message);
  }
  const baliza = balizaAnaliticas(ctx);
  if (baliza) html = html.replace("</body>", "  " + baliza + "\n</body>");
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
