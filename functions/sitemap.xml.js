/* Mapa del sitio para buscadores: /sitemap.xml
   Se arma en cada pedido con lo que un visitante puede ver (clave pública):
   las reglas RLS de Supabase solo devuelven noticias, coberturas y días
   PUBLICADOS, así que nunca aparecen borradores ni contenido privado.
   Campeonatos, categorías y jornadas se incluyen solo si tienen al menos
   una cobertura publicada (sin páginas vacías). */
import { configSupabase } from "./_lib/datos.js";

function cabeceras(clave) {
  const h = { apikey: clave, Accept: "application/json", "Accept-Profile": "public" };
  if (clave.startsWith("eyJ")) h.Authorization = "Bearer " + clave;
  return h;
}

async function leer(cfg, ruta) {
  const r = await fetch(cfg.url + "/rest/v1/" + ruta, { headers: cabeceras(cfg.clave) });
  if (!r.ok) throw new Error("Supabase respondió " + r.status + " en " + ruta.split("?")[0]);
  return r.json();
}

function xml(texto) {
  return String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function dia(valor) {
  if (!valor) return null;
  const d = new Date(valor);
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
}

export async function onRequestGet(ctx) {
  const origen = new URL(ctx.request.url).origin;
  const urls = [
    { loc: "/" },
    { loc: "/noticias" },
    { loc: "/coberturas" },
    { loc: "/agenda/" }
  ];

  try {
    const cfg = configSupabase(ctx.env);
    if (cfg) {
      const [noticias, albumes, dias, campeonatos, categorias, jornadas] = await Promise.all([
        leer(cfg, "noticias?select=slug,publicado_en,actualizado_en&order=publicado_en.desc.nullslast&limit=1000"),
        leer(cfg, "albumes?select=slug,actualizado_en,publicado_en,campeonato_id,categoria_id,jornada_id&order=fecha.desc.nullslast&limit=2000"),
        leer(cfg, "dias_cobertura?select=slug,fecha&order=fecha.desc&limit=1000"),
        leer(cfg, "campeonatos?select=id,slug"),
        leer(cfg, "categorias?select=id,campeonato_id,slug"),
        leer(cfg, "jornadas?select=id,slug")
      ]);

      for (const n of noticias) {
        if (n.slug) urls.push({ loc: "/noticias/" + n.slug, mod: dia(n.actualizado_en || n.publicado_en) });
      }
      for (const d of dias) {
        if (d.slug) urls.push({ loc: "/dias/" + d.slug, mod: dia(d.fecha) });
      }
      const conCampeonato = new Set(), conCategoria = new Set(), conJornada = new Set();
      for (const a of albumes) {
        if (!a.slug) continue;
        urls.push({ loc: "/coberturas/" + a.slug, mod: dia(a.actualizado_en || a.publicado_en) });
        if (a.campeonato_id) conCampeonato.add(a.campeonato_id);
        if (a.categoria_id) conCategoria.add(a.categoria_id);
        if (a.jornada_id) conJornada.add(a.jornada_id);
      }
      const slugCampeonato = new Map(campeonatos.map((c) => [c.id, c.slug]));
      for (const c of campeonatos) {
        if (c.slug && conCampeonato.has(c.id)) urls.push({ loc: "/campeonatos/" + c.slug });
      }
      for (const k of categorias) {
        const camp = slugCampeonato.get(k.campeonato_id);
        if (k.slug && camp && conCampeonato.has(k.campeonato_id) && conCategoria.has(k.id)) {
          urls.push({ loc: "/campeonatos/" + camp + "/" + k.slug });
        }
      }
      for (const j of jornadas) {
        if (j.slug && conJornada.has(j.id)) urls.push({ loc: "/jornadas/" + j.slug });
      }
    }
  } catch (error) {
    // Si Supabase no responde, se entrega igual el mapa con las páginas fijas.
    console.error("sitemap:", error);
  }

  const vistas = new Set();
  const cuerpo = urls
    .filter((u) => !vistas.has(u.loc) && vistas.add(u.loc))
    .map((u) => "  <url><loc>" + xml(origen + u.loc) + "</loc>" + (u.mod ? "<lastmod>" + u.mod + "</lastmod>" : "") + "</url>")
    .join("\n");

  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + cuerpo + "\n</urlset>\n",
    { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } }
  );
}

export const onRequestHead = onRequestGet;
