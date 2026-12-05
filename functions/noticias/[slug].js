/* Página pública de cada noticia: /noticias/<slug> */
import { obtenerPublicacion, listarNoticias, slugValido, catalogos, buscar } from "../_lib/datos.js";
import { paginaNoticia, paginaNoEncontrada, paginaError } from "../_lib/plantilla.js";

export async function onRequestGet(ctx) {
  const slug = String(ctx.params.slug || "").toLowerCase();
  if (!slugValido(slug)) return paginaNoEncontrada(ctx);
  try {
    const noticia = await obtenerPublicacion(ctx, "noticias", slug);
    if (!noticia) return paginaNoEncontrada(ctx);
    // "Más noticias" (primero las del mismo campeonato) y coberturas de ese campeonato.
    // Si algo falla, la noticia se muestra igual.
    const id = noticia.campeonatoId;
    const [delCampeonato, generales, coberturas] = await Promise.all([
      id ? listarNoticias(ctx, { limite: 3, excluir: slug, campeonatoId: id }).then((r) => r.items).catch(() => []) : [],
      listarNoticias(ctx, { limite: 3, excluir: slug }).then((r) => r.items).catch(() => []),
      id ? catalogos(ctx).then((cat) => buscar(ctx, cat, { p_campeonato: id, p_orden: "fecha" }, { limite: 3 })).then((r) => r.items).catch(() => []) : []
    ]);
    const vistas = new Set(delCampeonato.map((n) => n.slug));
    noticia.mas = delCampeonato.concat(generales.filter((n) => !vistas.has(n.slug))).slice(0, 3);
    noticia.masDelCampeonato = delCampeonato.length > 0 && delCampeonato.length >= noticia.mas.length;
    noticia.coberturas = coberturas;
    return paginaNoticia(ctx, noticia);
  } catch (error) {
    console.error("noticias:", error);
    return paginaError(ctx);
  }
}

export const onRequestHead = onRequestGet;
