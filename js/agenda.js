/* =========================================================
   RedDeportivaTV — Agenda deportiva (navegador)
   La página ya llega armada desde el servidor y funciona sin JavaScript
   (cada día y cada flecha son enlaces). Esto solo la hace más ágil:
   · cambia de día y de mes sin recargar (pide solo el mes que se mira);
   · flechas del teclado para moverse por los días;
   · arma el botón de WhatsApp con el número de la web y la fecha elegida.
   ========================================================= */
import {
  htmlCalendario, htmlDetalle, mesDe, mesValido, fechaValida, sumarDias, sumarMeses, diaSemana
} from "./agenda-vista.js";

const raiz = document.querySelector("[data-agenda]");
if (raiz) iniciar(raiz);

function iniciar(raiz) {
  const hoy = raiz.dataset.hoy;
  const cal = raiz.querySelector(".agenda__cal");
  const det = raiz.querySelector("#agendaDetalle");
  const meses = new Map();          // mes → items (lo ya pedido)
  let mes = raiz.dataset.mes;
  let sel = raiz.dataset.sel;
  let pidiendo = null;
  let destino = mes;                // último mes pedido (toques seguidos en «siguiente» no se pierden)

  try {
    const inicial = JSON.parse(document.getElementById("agendaDatos").textContent);
    meses.set(inicial.mes, inicial.items || []);
  } catch (e) { /* sin datos iniciales: se piden al navegar */ }

  armarWhatsapp(raiz);

  async function itemsDe(m) {
    if (meses.has(m)) return meses.get(m);
    const r = await fetch("/api/agenda?mes=" + encodeURIComponent(m), { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("agenda " + r.status);
    const datos = await r.json();
    meses.set(m, datos.items || []);
    return meses.get(m);
  }

  /* Va a un mes y un día. enfocar: deja el foco en el día (uso con teclado). */
  async function ir(nuevoMes, nuevoDia, { enfocar = false, mostrarDetalle = false } = {}) {
    if (!mesValido(nuevoMes)) return;
    destino = nuevoMes;
    const pedido = (pidiendo = nuevoMes + nuevoDia);
    let items;
    if (!meses.has(nuevoMes)) cal.setAttribute("aria-busy", "true");
    try {
      items = await itemsDe(nuevoMes);
    } catch (e) {
      cal.removeAttribute("aria-busy");
      det.innerHTML = '<section class="det det--error"><p class="det__frase">No pudimos cargar ese mes. Revisá la conexión y probá de nuevo.</p></section>';
      return;
    }
    if (pedido !== pidiendo) return;   // se tocó otra cosa mientras cargaba
    cal.removeAttribute("aria-busy");
    mes = nuevoMes; sel = nuevoDia;
    dibujarCalendario(htmlCalendario({ mes, items, hoy, sel }));
    det.innerHTML = htmlDetalle({ fecha: sel, items: items.filter((a) => a.fecha === sel), hoy });
    armarWhatsapp(det);
    history.replaceState(null, "", "?mes=" + mes + "&dia=" + sel + location.hash);
    if (enfocar) { const a = cal.querySelector(".dia--sel"); if (a) a.focus(); }
    if (mostrarDetalle) acercarDetalle();
    // El mes siguiente queda pedido de antemano: el próximo toque es instantáneo
    const proximo = sumarMeses(mes, 1);
    if (!meses.has(proximo)) setTimeout(() => itemsDe(proximo).catch(() => {}), 400);
  }

  /* Solo se reemplazan el título y la grilla: los botones ‹ Hoy › quedan en su
     lugar, así un toque que cae justo mientras se redibuja no se pierde. */
  function dibujarCalendario(html) {
    const nuevo = document.createElement("div");
    nuevo.innerHTML = html;
    const actual = cal.querySelector(".cal");
    if (!actual) { cal.replaceChildren(...nuevo.childNodes); return; }
    actual.querySelector(".cal__titulo").innerHTML = nuevo.querySelector(".cal__titulo").innerHTML;
    actual.querySelector(".cal__grilla").replaceWith(nuevo.querySelector(".cal__grilla"));
    const botones = nuevo.querySelectorAll(".cal__boton");
    actual.querySelectorAll(".cal__boton").forEach((b, i) => { b.href = botones[i].getAttribute("href"); b.dataset.mes = botones[i].dataset.mes; });
  }

  /* En el celular el detalle queda debajo del calendario: si no se ve, se acerca. */
  function acercarDetalle() {
    const r = det.getBoundingClientRect();
    if (r.top > window.innerHeight - 120) {
      const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      det.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "start" });
    }
  }

  const diaPara = (m) => (m === mesDe(hoy) ? hoy : m + "-01");

  raiz.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-dia], a[data-mes]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    if (a.dataset.dia) {
      const d = a.dataset.dia;
      const desdeProximos = !a.classList.contains("dia");
      ir(mesDe(d), d, { mostrarDetalle: !desdeProximos });
      if (desdeProximos) raiz.querySelector("#calendario")?.scrollIntoView({ block: "start" });
    } else {
      const m = a.dataset.paso ? sumarMeses(destino, Number(a.dataset.paso)) : a.dataset.mes;
      ir(m, a.dataset.ir || diaPara(m));
    }
  });

  /* Teclado dentro de la grilla: ← → un día, ↑ ↓ una semana,
     Inicio / Fin la semana, RePág / AvPág un mes. */
  cal.addEventListener("keydown", (e) => {
    const a = e.target.closest("a.dia");
    if (!a) return;
    const d = a.dataset.dia;
    let nuevo = null;
    switch (e.key) {
      case "ArrowLeft": nuevo = sumarDias(d, -1); break;
      case "ArrowRight": nuevo = sumarDias(d, 1); break;
      case "ArrowUp": nuevo = sumarDias(d, -7); break;
      case "ArrowDown": nuevo = sumarDias(d, 7); break;
      case "Home": nuevo = sumarDias(d, -diaSemana(d)); break;
      case "End": nuevo = sumarDias(d, 6 - diaSemana(d)); break;
      case "PageUp": nuevo = mismoDia(d, -1); break;
      case "PageDown": nuevo = mismoDia(d, 1); break;
      case " ": nuevo = d; break;
      default: return;
    }
    if (!fechaValida(nuevo)) return;
    e.preventDefault();
    ir(mesDe(nuevo), nuevo, { enfocar: true });
  });
}

/* El mismo número de día en otro mes (31 de enero → 28 de febrero) */
function mismoDia(f, n) {
  const m = sumarMeses(mesDe(f), n);
  const ultimo = sumarDias(sumarMeses(m, 1) + "-01", -1);
  const d = m + "-" + f.slice(8);
  return d > ultimo || !fechaValida(d) ? ultimo : d;
}

/* WhatsApp con el número cargado en js/data.js y el mensaje con la fecha.
   Sin número: queda el enlace a la sección de contacto. */
function armarWhatsapp(donde) {
  const w = (window.RDTV && window.RDTV.whatsapp) || {};
  const numero = String(w.numero || "").replace(/\D/g, "");
  if (!numero) return;
  donde.querySelectorAll("a[data-whatsapp]").forEach((a) => {
    a.href = "https://wa.me/" + numero + "?text=" + encodeURIComponent(a.dataset.whatsapp);
  });
}
