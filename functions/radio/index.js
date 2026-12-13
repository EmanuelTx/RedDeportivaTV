/* =========================================================
   /radio/ — RedDeportiva Radio: escuchar el partido sin video.
   La página llega con el estado real (¿al aire o no?) para no mostrar
   nunca un «en vivo» falso; js/radio.js arma el reproductor y lo mantiene
   actualizado. No se descarga audio hasta que la persona toca «Escuchar».
   ========================================================= */
import { documento, esc, paginaError } from "../_lib/plantilla.js";
import { estadoRadio } from "../_lib/radio.js";

export async function onRequestGet(ctx) {
  try {
    const url = new URL(ctx.request.url);
    const r = await estadoRadio(ctx);
    r.video_url = null;   // «Ver con video» lo decide /api/en-vivo (solo con un video realmente en vivo)
    const partido = r.local && r.visitante ? `${r.local} vs ${r.visitante}` : r.titulo || "";
    const titulo = r.al_aire && partido ? "Escuchá en vivo: " + partido : "RedDeportiva Radio";
    const estadoPublico = JSON.stringify(r);

    const cuerpo = `
    <div class="container radio-pagina">
      <header class="radio-pagina__cab">
        <p class="radio-pagina__marca">RedDeportiva Radio</p>
        <h1>Audio en vivo</h1>
        <p class="radio-pagina__texto">${r.al_aire
          ? "Escuchá el relato del partido con muy pocos datos móviles y seguí navegando por la página o usando otras aplicaciones."
          : "Ahora no estamos al aire. Cuando transmitamos un partido, desde acá vas a poder escucharlo en vivo, sin video y con muy pocos datos."}</p>
      </header>
      <section class="radio-pagina__reproductor" aria-label="Reproductor" data-radio-pagina data-estado="${esc(estadoPublico)}">
        <p class="rr-conexion">Cargando el reproductor…</p>
        <noscript><p>Para escuchar la radio hace falta activar JavaScript.</p></noscript>
      </section>
      <section class="radio-pagina__ayuda" aria-labelledby="radio-ayuda">
        <h2 id="radio-ayuda">Para escuchar mejor</h2>
        <ul>
          <li>Podés bloquear la pantalla o abrir otra aplicación: el audio sigue y lo controlás desde la pantalla de bloqueo.</li>
          <li>Si se corta la señal, el reproductor se reconecta solo.</li>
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
      extraCss: ["/css/radio.css?v=2026-12-13"]
    });
  } catch (error) {
    console.error("radio:", error.message);
    return paginaError(ctx);
  }
}

export const onRequestHead = onRequestGet;
