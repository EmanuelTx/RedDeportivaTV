/* =========================================================
   /api/agenda?mes=AAAA-MM — agenda pública de un mes (semanas completas).
   Solo lo que devuelve public.agenda_publica(): sin notas, sin lugares
   privados, sin nombres de reservas privadas y sin cancelados.
   ========================================================= */
import { agendaPublica } from "../_lib/datos.js";
import { hoyParaguay, mesValido, mesDe, rangoGrilla } from "../../js/agenda-vista.js";

function json(cuerpo, estado = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": estado === 200 ? "public, max-age=60" : "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex"
    }
  });
}

export async function onRequestGet(ctx) {
  const url = new URL(ctx.request.url);
  const hoy = hoyParaguay();
  const pedido = url.searchParams.get("mes");
  if (pedido && !mesValido(pedido)) return json({ error: "Mes inválido" }, 400);
  const mes = pedido || mesDe(hoy);
  try {
    const { desde, hasta } = rangoGrilla(mes);
    return json({ mes, desde, hasta, hoy, items: await agendaPublica(ctx, desde, hasta) });
  } catch (error) {
    console.error("api/agenda:", error.message);
    return json({ error: "No disponible" }, 503);
  }
}
