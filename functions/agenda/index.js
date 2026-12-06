/* =========================================================
   Agenda deportiva: /agenda/?mes=AAAA-MM&dia=AAAA-MM-DD
   Página pública con el calendario del mes, el detalle del día elegido y
   los próximos eventos públicos. Funciona completa sin JavaScript (cada
   día es un enlace); con JavaScript (js/agenda.js) cambia de día y de mes
   sin recargar. Solo muestra lo que devuelve public.agenda_publica():
   la privacidad la decide la base, no esta página.
   ========================================================= */
import { agendaPublica } from "../_lib/datos.js";
import { documento, esc, paginaError } from "../_lib/plantilla.js";
import {
  hoyParaguay, mesValido, fechaValida, mesDe, rangoGrilla, sumarDias,
  htmlCalendario, htmlDetalle, htmlProximos
} from "../../js/agenda-vista.js";

export async function onRequestGet(ctx) {
  try {
    const url = new URL(ctx.request.url);
    const hoy = hoyParaguay();
    const pedidoDia = url.searchParams.get("dia");
    const pedidoMes = url.searchParams.get("mes");
    const dia = fechaValida(pedidoDia) ? pedidoDia : null;
    const mes = dia ? mesDe(dia) : mesValido(pedidoMes) ? pedidoMes : mesDe(hoy);
    // Día elegido: el pedido, o hoy si es este mes, o el primero del mes
    const sel = dia || (mes === mesDe(hoy) ? hoy : mes + "-01");

    const { desde, hasta } = rangoGrilla(mes);
    const finProximos = sumarDias(hoy, 60);
    const [items, proximos] = await Promise.all([
      agendaPublica(ctx, desde, hasta),
      agendaPublica(ctx, hoy, finProximos)
    ]);
    const delDia = items.filter((a) => a.fecha === sel);

    const cuerpo = `
    <section class="agenda" data-agenda data-mes="${esc(mes)}" data-hoy="${esc(hoy)}" data-sel="${esc(sel)}">
      <header class="agenda__cab">
        <h1 class="agenda__titulo">Agenda deportiva</h1>
        <p class="agenda__bajada">Elegí un día para ver lo que tenemos agendado y consultanos por WhatsApp. Un día sin reservas no está garantizado: la confirmación siempre la damos nosotros.</p>
      </header>
      <div class="agenda__cuerpo">
        <div class="agenda__cal">${htmlCalendario({ mes, items, hoy, sel })}</div>
        <div class="agenda__det" id="agendaDetalle" aria-live="polite">${htmlDetalle({ fecha: sel, items: delDia, hoy })}</div>
      </div>
      <section class="agenda__prox" aria-labelledby="prox-titulo">
        <h2 class="agenda__sub" id="prox-titulo">Próximos eventos</h2>
        ${htmlProximos(proximos, hoy)}
      </section>
      <script type="application/json" id="agendaDatos">${JSON.stringify({ mes, desde, hasta, items }).replace(/</g, "\u003c")}</script>
    </section>`;

    const filtrada = Boolean(pedidoDia || pedidoMes);
    return documento({
      ctx,
      titulo: "Agenda deportiva",
      descripcion: "Agenda de coberturas de RedDeportivaTV en Ciudad del Este: fotografía deportiva, transmisiones en vivo y videos resumen. Consultá disponibilidad por WhatsApp.",
      tipo: "website", cuerpo, estado: 200,
      // Una sola página para buscadores: /agenda/ (los meses y días filtrados no se indexan)
      noindex: filtrada || url.hostname.endsWith(".pages.dev"),
      canonica: url.origin + "/agenda/",
      extraCss: ["/css/agenda.css?v=2026-12-07b"],
      modulos: ["/js/agenda.js?v=2026-12-07b"]
    });
  } catch (error) {
    console.error("agenda:", error.message);
    return paginaError(ctx);
  }
}

export const onRequestHead = onRequestGet;
