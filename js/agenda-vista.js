/* =========================================================
   RedDeportivaTV — Agenda deportiva: vista compartida
   La usan el servidor (functions/agenda, primera carga, sin JavaScript)
   y el navegador (js/agenda.js, cambio de mes y de día sin recargar).
   Solo arma HTML con datos YA filtrados por la base (agenda_publica):
   acá nunca llegan notas, lugares privados ni nombres de reservas.

   Fechas: siempre texto «AAAA-MM-DD» (fecha de Paraguay) y cálculos en
   UTC puro, así ninguna zona horaria puede correr un día.
   ========================================================= */

export const SERVICIOS = {
  fotografia: "Fotografía deportiva",
  transmision: "Transmisión en vivo",
  resumen: "Videos resumen",
  narracion: "Narración deportiva",
  cobertura: "Cobertura completa",
  otro: "Otro servicio",
  no_disponible: "Fecha no disponible"
};
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const DIAS_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const PISTA = { desde: 7 * 60, hasta: 23 * 60 };    // franja que se dibuja: 07:00–23:00
const LABORAL = { desde: 8 * 60, hasta: 22 * 60 };  // horarios que se ofrecen como libres
const DURACION_SIN_FIN = 120;                      // sin hora de fin: se estiman 2 h

export function esc(v) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/* ---------- Fechas ---------- */
export const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MES_RE = /^\d{4}-\d{2}$/;
const utc = (iso) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const iso = (d) => d.toISOString().slice(0, 10);
export function sumarDias(f, n) { const d = utc(f); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
export function diaSemana(f) { return (utc(f).getUTCDay() + 6) % 7; }           // 0 = lunes
export function mesDe(f) { return f.slice(0, 7); }
export function sumarMeses(mes, n) { const [a, m] = mes.split("-").map(Number); return iso(new Date(Date.UTC(a, m - 1 + n, 1))).slice(0, 7); }
export function fechaValida(f) { return FECHA_RE.test(f || "") && iso(utc(f)) === f && f >= "2024-01-01" && f <= "2100-12-31"; }
export function mesValido(m) { return MES_RE.test(m || "") && fechaValida(m + "-01"); }
export function hoyParaguay(ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}
/* Semanas completas (lunes a domingo) que cubren el mes: 5 o 6 semanas, máx. 42 días */
export function rangoGrilla(mes) {
  const primero = mes + "-01";
  const ultimo = sumarDias(sumarMeses(mes, 1) + "-01", -1);
  return { desde: sumarDias(primero, -diaSemana(primero)), hasta: sumarDias(ultimo, 6 - diaSemana(ultimo)), primero, ultimo };
}
export function fechaLarga(f, { conAnio = true, conDia = false } = {}) {
  const [a, m, d] = f.split("-").map(Number);
  return (conDia ? DIAS[diaSemana(f)] + " " : "") + d + " de " + MESES[m - 1] + (conAnio ? " de " + a : "");
}
export function nombreMes(mes) { const [a, m] = mes.split("-").map(Number); return { mes: MESES[m - 1], anio: a }; }

/* ---------- Horarios ---------- */
export const hhmm = (t) => (t ? String(t).slice(0, 5) : "");
const minutos = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
const reloj = (min) => String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
export function horario(a) {
  if (a.todo_el_dia) return "Todo el día";
  if (!a.hora_inicio) return "Horario a confirmar";
  return a.hora_fin ? hhmm(a.hora_inicio) + " a " + hhmm(a.hora_fin) : "Desde las " + hhmm(a.hora_inicio);
}
/* Bloques ocupados en minutos (para la franja y los horarios libres) */
function bloques(items) {
  return items.filter((a) => !a.todo_el_dia && a.hora_inicio).map((a) => {
    const i = minutos(a.hora_inicio);
    return { i, f: a.hora_fin ? minutos(a.hora_fin) : Math.min(i + DURACION_SIN_FIN, 24 * 60), a };
  }).sort((x, y) => x.i - y.i);
}
/* Horarios sin reservas dentro de 08:00–22:00. null si no se puede saber
   (todo el día, o alguna actividad sin horario). */
export function horariosLibres(items) {
  if (items.some((a) => a.todo_el_dia || !a.hora_inicio)) return null;
  const libres = []; let cursor = LABORAL.desde;
  for (const b of bloques(items)) {
    if (b.i - cursor >= 60) libres.push([cursor, Math.min(b.i, LABORAL.hasta)]);
    cursor = Math.max(cursor, b.f);
  }
  if (LABORAL.hasta - cursor >= 60) libres.push([cursor, LABORAL.hasta]);
  return libres.filter(([i, f]) => f - i >= 60).map(([i, f]) => [reloj(i), reloj(f)]);
}

/* ---------- Estado de un día ---------- */
export const ESTADOS = {
  libre:          { corto: "Sin reservas",   largo: "Sin reservas registradas" },
  parcial:        { corto: "Consultar",      largo: "Consultar disponibilidad por WhatsApp" },
  completo:       { corto: "Completo",       largo: "Día completo reservado" },
  no_disponible:  { corto: "No disponible",  largo: "Fecha no disponible" },
  pasado:         { corto: "Pasado",         largo: "Fecha pasada" }
};
/* Solo se afirma lo que se sabe con certeza:
   · «No disponible»: una fecha bloqueada todo el día.
   · «Día completo»: «Cobertura completa» (todo el equipo) todo el día, ya
     confirmada (o un compromiso privado de todo el equipo).
   · Cualquier otra actividad no dice si el servicio que pide el visitante
     está libre (puede ser otra persona o la misma): el día queda como
     «Consultar disponibilidad por WhatsApp». Nunca se suman actividades
     para deducir que el equipo está completo. */
export const ocupaTodo = (a) => Boolean(a.ocupa_todo) || a.tipo === "no_disponible";
export function estadoDia(items, fecha, hoy) {
  if (fecha < hoy) return "pasado";
  const enteras = items.filter((a) => a.todo_el_dia);
  if (enteras.some((a) => a.tipo === "no_disponible")) return "no_disponible";
  if (enteras.some((a) => ocupaTodo(a) && a.estado !== "pendiente")) return "completo";
  return items.length ? "parcial" : "libre";
}
export function agrupar(items) {
  const m = new Map();
  for (const a of items) { if (!m.has(a.fecha)) m.set(a.fecha, []); m.get(a.fecha).push(a); }
  return m;
}

/* ---------- Íconos (trazo, como el resto de la web) ---------- */
const P = {
  fotografia: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
  transmision: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5"/>',
  resumen: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  narracion: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>',
  cobertura: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8"/>',
  otro: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  no_disponible: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  reserva: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  ocupado: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  anterior: '<path d="m15 6-6 6 6 6"/>',
  siguiente: '<path d="m9 6 6 6-6 6"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  whatsapp: null
};
export function icono(n) { return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.otro}</svg>`; }

/* ---------- Franja de horas de un día (mini, en la grilla) ---------- */
function pista(items, estado) {
  if (estado === "completo" || estado === "no_disponible") return `<span class="dia__pista dia__pista--llena" aria-hidden="true"></span>`;
  const segs = bloques(items).map((b) => {
    const i = Math.max(b.i, PISTA.desde), f = Math.min(b.f, PISTA.hasta);
    if (f <= i) return "";
    const izq = ((i - PISTA.desde) / (PISTA.hasta - PISTA.desde)) * 100;
    const ancho = Math.max(((f - i) / (PISTA.hasta - PISTA.desde)) * 100, 6);
    // Rojo lleno: ocupa a todo el equipo. Rayado: un solo servicio (puede haber lugar para otro).
    return `<i${ocupaTodo(b.a) ? "" : ' class="uno"'} style="left:${izq.toFixed(1)}%;width:${ancho.toFixed(1)}%"></i>`;
  }).join("");
  const entero = items.some((a) => a.todo_el_dia) ? `<i class="uno entero"></i>` : "";
  const sinHora = items.some((a) => !a.todo_el_dia && !a.hora_inicio) ? `<i class="sin-hora"></i>` : "";
  return items.length ? `<span class="dia__pista" aria-hidden="true">${entero}${segs}${sinHora}</span>` : "";
}

/* ---------- Calendario del mes ---------- */
export function htmlCalendario({ mes, items, hoy, sel }) {
  const { desde, hasta } = rangoGrilla(mes);
  const porDia = agrupar(items);
  const { mes: nombre, anio } = nombreMes(mes);
  const ant = sumarMeses(mes, -1), sig = sumarMeses(mes, 1);
  const enlace = (m, d) => "?mes=" + m + (d ? "&dia=" + d : "") + "#calendario";
  let filas = "", f = desde;
  while (f <= hasta) {
    let celdas = "";
    for (let i = 0; i < 7; i++, f = sumarDias(f, 1)) {
      const lista = porDia.get(f) || [];
      const estado = estadoDia(lista, f, hoy);
      const fuera = mesDe(f) !== mes;
      const clases = ["dia", "dia--" + estado];
      if (fuera) clases.push("dia--fuera");
      if (f === hoy) clases.push("dia--hoy");
      if (f === sel) clases.push("dia--sel");
      // Lo que lee un lector de pantalla: «sábado 12 de diciembre, hoy, con actividades agendadas (2)»
      const etiqueta = fechaLarga(f, { conAnio: false, conDia: true }) + (f === hoy ? ", hoy" : "") + ", " +
        ESTADOS[estado].largo.toLowerCase() + (lista.length && estado !== "pasado" ? " (" + lista.length + ")" : "");
      const marca = estado === "completo" ? "●" : estado === "no_disponible" ? "✕" : "";
      celdas += `<td><a class="${clases.join(" ")}" href="${enlace(mesDe(f), f)}" data-dia="${f}" aria-label="${esc(etiqueta)}"${f === sel ? ' aria-current="date"' : ""}${f === sel ? "" : ' tabindex="-1"'}>` +
        `<span class="dia__n">${Number(f.slice(8))}</span>${marca ? `<span class="dia__marca" aria-hidden="true">${marca}</span>` : ""}${estado === "pasado" ? "" : pista(lista, estado)}</a></td>`;
    }
    filas += `<tr>${celdas}</tr>`;
  }
  return `
      <div class="cal" id="calendario">
        <div class="cal__cab">
          <h2 class="cal__titulo" id="cal-titulo" aria-live="polite"><span class="cal__mes">${esc(nombre)}</span> <span class="cal__anio">${anio}</span></h2>
          <div class="cal__nav">
            <a class="cal__boton" href="${enlace(ant)}" data-mes="${ant}" data-paso="-1" aria-label="Mes anterior">${icono("anterior")}</a>
            <a class="cal__boton cal__boton--hoy" href="${enlace(mesDe(hoy), hoy)}" data-mes="${mesDe(hoy)}" data-ir="${hoy}">Hoy</a>
            <a class="cal__boton" href="${enlace(sig)}" data-mes="${sig}" data-paso="1" aria-label="Mes siguiente">${icono("siguiente")}</a>
          </div>
        </div>
        <table class="cal__grilla" aria-labelledby="cal-titulo">
          <thead><tr>${DIAS_CORTOS.map((d, i) => `<th scope="col"><abbr title="${DIAS[i]}">${d}</abbr></th>`).join("")}</tr></thead>
          <tbody>${filas}</tbody>
        </table>
        <ul class="cal__leyenda" aria-label="Referencias">
          <li><span class="ref ref--libre" aria-hidden="true"></span>Sin reservas</li>
          <li><span class="ref ref--parcial" aria-hidden="true"><i></i></span>Con actividades: consultar</li>
          <li><span class="ref ref--completo" aria-hidden="true">●</span>Día completo</li>
          <li><span class="ref ref--no" aria-hidden="true">✕</span>No disponible</li>
        </ul>
        <p class="cal__aviso">Orientativo: cada fecha se confirma por WhatsApp.</p>
      </div>`;
}

/* ---------- Detalle del día elegido ---------- */
const mensajeWhatsapp = (f) => `Hola, quisiera consultar disponibilidad para una cobertura deportiva el ${fechaLarga(f)}.`;
export function htmlDetalle({ fecha, items, hoy }) {
  const estado = estadoDia(items, fecha, hoy);
  const [, , d] = fecha.split("-").map(Number);
  const titulo = `<p class="det__dia">${esc(DIAS[diaSemana(fecha)])}${fecha === hoy ? " · hoy" : ""}</p>
        <h2 class="det__fecha" id="det-titulo"><span class="det__num">${d}</span> ${esc(fechaLarga(fecha).replace(/^\d+ de /, "de "))}</h2>`;
  const libres = estado === "parcial" || estado === "libre" ? horariosLibres(items) : null;

  const frases = {
    libre: "No hay reservas registradas para este día. Escribinos para confirmar la disponibilidad.",
    parcial: "Hay actividades agendadas este día. Según el servicio y el horario que necesites, puede que podamos tomar tu evento: escribinos y te confirmamos.",
    completo: "Todo el equipo está reservado este día. Igual podés consultarnos.",
    no_disponible: "Esta fecha no está disponible.",
    pasado: "Esta fecha ya pasó."
  };

  const lista = items.length && estado !== "pasado" ? `
        <ol class="acts">${items.map((a) => {
          const tipo = a.tipo;
          const nombre = tipo === "publica" ? a.titulo : tipo === "reserva" ? "Reservado" : tipo === "no_disponible" ? "No disponible" : "Horario ocupado";
          const datos = tipo === "publica" ? [SERVICIOS[a.servicio], a.campeonato, a.lugar].filter(Boolean)
            : tipo !== "no_disponible" && ocupaTodo(a) ? ["Ocupa a todo el equipo"] : [];
          const chip = a.estado === "confirmada" ? `<span class="chip-est chip-est--ok">Confirmada</span>`
            : a.estado === "pendiente" ? `<span class="chip-est chip-est--pend">Pendiente de confirmación</span>` : "";
          return `
          <li class="act act--${esc(tipo)}${a.estado === "pendiente" ? " act--pendiente" : ""}">
            <span class="act__hora">${esc(horario(a))}</span>
            <span class="act__icono">${icono(tipo === "publica" ? a.servicio : tipo)}</span>
            <span class="act__texto"><strong>${esc(nombre)}</strong>${datos.length ? `<span>${datos.map(esc).join(" · ")}</span>` : ""}</span>
            ${chip}
          </li>`;
        }).join("")}
        </ol>` : "";

  const textoLibres = libres && libres.length && items.length ? `
        <p class="det__libres"><strong>Horarios sin ninguna actividad:</strong> ${libres.map(([i, f]) => (f === "22:00" ? "desde las " + i : i + " a " + f)).map(esc).join(", ")}</p>` : "";

  const accion = estado === "pasado" || estado === "no_disponible" ? "" : `
        <div class="det__accion">
          <a class="btn btn--whatsapp det__wa" href="/#contacto" data-whatsapp="${esc(mensajeWhatsapp(fecha))}" target="_blank" rel="noopener">${ICONO_WA}<span>Consultar por WhatsApp</span></a>
          <p class="det__nota">La disponibilidad es orientativa: la confirmamos siempre por WhatsApp. No se cobra ni se reserva nada desde esta página.</p>
        </div>`;

  return `
      <section class="det det--${estado}" id="detalle" aria-labelledby="det-titulo">
        ${titulo}
        <p class="det__estado"><span class="det__senal" aria-hidden="true"></span><strong>${esc(ESTADOS[estado].largo)}</strong></p>
        <p class="det__frase">${esc(frases[estado])}</p>${lista}${textoLibres}${accion}
      </section>`;
}

/* ---------- Próximos eventos (solo los públicos) ---------- */
export function htmlProximos(items, hoy) {
  const lista = items.filter((a) => a.tipo === "publica" && a.fecha >= hoy).slice(0, 6);
  if (!lista.length) return `<p class="prox__vacio">Todavía no hay eventos públicos agendados. Consultá cualquier fecha en el calendario.</p>`;
  return `<ol class="prox">${lista.map((a) => {
    const [, m, d] = a.fecha.split("-").map(Number);
    return `
        <li><a class="prox__item" href="?mes=${mesDe(a.fecha)}&dia=${a.fecha}#calendario" data-dia="${a.fecha}">
          <span class="prox__fecha"><b>${d}</b><span>${MESES[m - 1].slice(0, 3)}</span></span>
          <span class="prox__texto"><strong>${esc(a.titulo)}</strong><span>${esc([DIAS[diaSemana(a.fecha)], horario(a), SERVICIOS[a.servicio], a.campeonato, a.estado === "pendiente" ? "Pendiente de confirmación" : "Confirmada"].filter(Boolean).join(" · "))}</span></span>
        </a></li>`;
  }).join("")}
      </ol>`;
}

const ICONO_WA = '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.5-.3Z"/></svg>';
