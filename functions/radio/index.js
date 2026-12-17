/* =========================================================
   /radio/ — RedDeportiva Radio: escuchar el partido sin video.
   La página llega con el estado real (¿al aire o no?) para no mostrar
   nunca un «en vivo» falso; js/radio.js arma el reproductor y lo mantiene
   actualizado. No se descarga audio hasta que la persona toca «Escuchar».
   ========================================================= */
import { documento, esc, paginaError } from "../_lib/plantilla.js";
import { estadoRadio } from "../_lib/radio.js";

// Textos que js/radio.js cambia en vivo, sin recargar, cuando la emisión empieza o termina.
const TEXTO_AIRE = "Escuchá el relato del partido con muy pocos datos móviles y seguí navegando por la página o usando otras aplicaciones.";
const TEXTO_FUERA = "Ahora no estamos al aire. Cuando transmitamos un partido, desde acá vas a poder escucharlo en vivo, sin video y con muy pocos datos.";
// Ayuda según el reproductor. Solo lo comprobado en teléfonos reales:
//  · propio (Icecast): sigue con la pantalla bloqueada, controles con logo y partido, reconexión sola (iPhone, 12-13/12/2026);
//  · Caster gratuito: el audio sigue con la pantalla bloqueada, SIN controles, logo ni datos (iPhone del responsable, 16/12/2026);
//    si se corta, la página avisa cuando vuelve y hay que tocar PLAY.
//  · sin saber cuál (radio apagada): solo lo que vale para los dos.
const AYUDA = {
  propio: {
    bloqueo: "Podés bloquear la pantalla o abrir otra aplicación: el audio sigue y lo controlás desde la pantalla de bloqueo.",
    corte: "Si se corta la señal, el reproductor se reconecta solo."
  },
  externo: {
    bloqueo: "Podés bloquear la pantalla o abrir otra aplicación: el audio sigue sonando. Para pausarlo, volvé a esta página (la pantalla bloqueada no muestra controles de la radio).",
    corte: "Si se corta la señal, te avisamos en esta página cuando vuelva la transmisión: tocá PLAY en el reproductor para seguir escuchando."
  },
  neutro: {
    bloqueo: "Podés bloquear la pantalla o abrir otra aplicación: el audio sigue sonando.",
    corte: "Si se corta la señal, en esta página vas a ver cuándo vuelve la transmisión."
  }
};
const CASTER_RE = /^https:\/\/(?:www\.)?caster\.fm\/reproductor\//;
const tipoReproductor = (r) => (!r || !r.audio_url ? "neutro" : CASTER_RE.test(r.audio_url) ? "externo" : "propio");

export async function onRequestGet(ctx) {
  try {
    const url = new URL(ctx.request.url);
    const r = await estadoRadio(ctx);
    r.video_url = null;   // «Ver con video» lo decide /api/en-vivo (solo con un video realmente en vivo)
    const partido = r.local && r.visitante ? `${r.local} vs ${r.visitante}` : r.titulo || "";
    const titulo = r.al_aire && partido ? "Escuchá en vivo: " + partido : "RedDeportiva Radio";
    const estadoPublico = JSON.stringify(r);
    const ayuda = AYUDA[tipoReproductor(r)];

    const cuerpo = `
    <div class="container radio-pagina">
      <header class="radio-pagina__cab">
        <p class="radio-pagina__marca">RedDeportiva Radio</p>
        <h1>Audio en vivo</h1>
        <p class="radio-pagina__texto" data-radio-intro>${r.al_aire ? TEXTO_AIRE : TEXTO_FUERA}</p>
      </header>
      <section class="radio-pagina__reproductor" aria-label="Reproductor" data-radio-pagina data-estado="${esc(estadoPublico)}"
        data-texto-aire="${esc(TEXTO_AIRE)}" data-texto-fuera="${esc(TEXTO_FUERA)}" data-ayuda="${esc(JSON.stringify(AYUDA))}">
        <p class="rr-conexion">Cargando el reproductor…</p>
        <noscript><p>Para escuchar la radio hace falta activar JavaScript.</p></noscript>
      </section>
      <section class="radio-pagina__ayuda" aria-labelledby="radio-ayuda">
        <h2 id="radio-ayuda">Para escuchar mejor</h2>
        <ul>
          <li data-ayuda-item="bloqueo">${ayuda.bloqueo}</li>
          <li data-ayuda-item="corte">${ayuda.corte}</li>
          <li>Mientras escuchás, podés recorrer las fotos, las noticias y los campeonatos sin que se corte.</li>
          <li>El audio llega con unos segundos de diferencia respecto del video.</li>
        </ul>
      </section>
    </div>`;

    return documento({
      ctx,
      titulo,
      descripcion: "Escuchá en vivo el relato de las transmisiones deportivas de RedDeportivaTV, solo audio y con muy pocos datos móviles.",
      tipo: "website", cuerpo, estado: 200,
      noindex: url.hostname.endsWith(".pages.dev"),
      canonica: url.origin + "/radio/",
      extraCss: ["/css/radio.css?v=2026-12-18"]
    });
  } catch (error) {
    console.error("radio:", error.message);
    return paginaError(ctx);
  }
}

export const onRequestHead = onRequestGet;
