/* =========================================================
   Panel RedDeportivaTV · utilidades de interfaz
   Todo el texto se inserta con textContent (nunca innerHTML con datos).
   ========================================================= */

/* Crea un elemento: h("button", { class: "btn", onclick: fn }, "Texto") */
export function h(etiqueta, atributos = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos || {})) {
    if (valor == null || valor === false) continue;
    if (clave === "class") el.className = valor;
    else if (clave === "text") el.textContent = valor;
    else if (clave.startsWith("on") && typeof valor === "function") el.addEventListener(clave.slice(2), valor);
    else if (clave === "dataset") Object.assign(el.dataset, valor);
    else if (clave in el && typeof valor !== "string") el[clave] = valor;
    else el.setAttribute(clave, valor === true ? "" : String(valor));
  }
  agregar(el, hijos);
  return el;
}

function agregar(el, hijos) {
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo == null || hijo === false) continue;
    el.appendChild(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
}

export function vaciar(el, ...hijos) {
  el.replaceChildren();
  agregar(el, hijos);
  return el;
}

/* ---------- Avisos ---------- */

export function aviso(mensaje, tipo = "ok") {
  const zona = document.getElementById("avisos");
  // Si hay una ventana abierta, el aviso va dentro de ella: si no, quedaría
  // tapado por el fondo oscuro de la ventana.
  const abierta = [...document.querySelectorAll("dialog[open]")].pop();
  if (abierta && zona.parentNode !== abierta) abierta.appendChild(zona);
  const el = h("div", { class: "aviso aviso--" + tipo, role: tipo === "error" ? "alert" : "status" }, mensaje);
  zona.appendChild(el);
  setTimeout(() => el.classList.add("aviso--fuera"), tipo === "error" ? 7000 : 3500);
  setTimeout(() => el.remove(), tipo === "error" ? 7600 : 4100);
}

/* ---------- Área visible real (Safari de iPhone) ----------
   En Safari, 100vh mide la pantalla como si sus barras estuvieran ocultas y
   no se achica al abrir el teclado. visualViewport sí da el área que de
   verdad se ve; la guardamos en variables CSS que usan el panel y las
   ventanas: --vv-alto (alto visible), --vv-arriba (desplazamiento) y
   --vv-desfase (cuánto tapa el teclado por abajo, en negativo). */
export function seguirAreaVisible() {
  const vv = window.visualViewport;
  const raiz = document.documentElement;
  if (!vv || raiz.dataset.vv) return;
  raiz.dataset.vv = "1";
  let pendiente = false;
  const medir = () => {
    pendiente = false;
    raiz.style.setProperty("--vv-alto", vv.height + "px");
    raiz.style.setProperty("--vv-arriba", vv.offsetTop + "px");
    raiz.style.setProperty("--vv-desfase", Math.min(0, vv.offsetTop + vv.height - window.innerHeight) + "px");
  };
  const pedir = () => { if (!pendiente) { pendiente = true; requestAnimationFrame(medir); } };
  vv.addEventListener("resize", pedir);
  vv.addEventListener("scroll", pedir);
  window.addEventListener("orientationchange", () => setTimeout(medir, 300));
  medir();
}

/* ---------- Diálogos ----------
   Una sola ventana para todos los formularios: cabecera fija, contenido con
   su propio desplazamiento y la fila de botones final (.acciones) fija abajo.
   En el celular ocupa toda el área visible, así Guardar nunca queda detrás de
   las barras de Safari ni del teclado. */

export function dialogo(titulo, contenido, { ancho = false } = {}) {
  seguirAreaVisible();
  const cerrarBtn = h("button", { class: "dlg__cerrar", type: "button", "aria-label": "Cerrar sin guardar" }, "×");
  const cuerpo = h("div", { class: "dlg__cuerpo" }, contenido);
  const dlg = h("dialog", { class: "dlg" + (ancho ? " dlg--ancho" : "") },
    h("div", { class: "dlg__cabeza" }, h("h2", { text: titulo }), cerrarBtn),
    cuerpo
  );
  // La última fila de botones queda fija al pie de la ventana.
  const ultimo = cuerpo.lastElementChild;
  const filaFinal = ultimo && (ultimo.matches(".acciones") ? ultimo
    : ultimo.lastElementChild && ultimo.lastElementChild.matches(".acciones") ? ultimo.lastElementChild : null);
  if (filaFinal) filaFinal.classList.add("acciones--pie");
  // Al tocar un campo, llevarlo a la zona visible (por encima del teclado).
  cuerpo.addEventListener("focusin", (ev) => {
    const t = ev.target;
    if (!t.matches("input, select, textarea")) return;
    setTimeout(() => { try { t.scrollIntoView({ block: "nearest" }); } catch { /* nada */ } }, 350);
  });
  cerrarBtn.addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => {
    const zona = document.getElementById("avisos");
    if (zona && dlg.contains(zona)) document.body.appendChild(zona);
    dlg.remove();
    if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("con-dialogo");
  });
  document.body.appendChild(dlg);
  document.documentElement.classList.add("con-dialogo");
  dlg.showModal();
  return dlg;
}

export function confirmar(mensaje, { aceptar = "Aceptar", peligro = false, titulo } = {}) {
  return new Promise((resolver) => {
    let resultado = false;
    const si = h("button", { class: "btn " + (peligro ? "btn--peligro-lleno" : "btn--primary"), type: "button" }, aceptar);
    const no = h("button", { class: "btn btn--sec", type: "button" }, "Cancelar");
    const dlg = dialogo(titulo || (peligro ? "¿Seguro?" : "Confirmar"), [h("p", { class: "confirmar__texto", text: mensaje }), h("div", { class: "acciones" }, no, si)]);
    si.addEventListener("click", () => { resultado = true; dlg.close(); });
    no.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => resolver(resultado));
    no.focus();
  });
}

/* ---------- Piezas comunes de todas las pantallas ----------
   Mismo orden en todo el panel:
     ← Volver   (si es una pantalla interna)
     Título     + estado (si corresponde)
     Guía: una frase que dice qué se hace acá
     Acción principal (botón rojo, una sola por pantalla)               */

export function encabezado({ titulo, guia, volver, accion, estado } = {}) {
  return h("header", { class: "encabezado" },
    volver ? h("a", { class: "volver", href: volver.href }, "← " + volver.texto) : null,
    h("div", { class: "encabezado__fila" },
      h("h1", { text: titulo }),
      estado || null,
      accion ? h("div", { class: "encabezado__accion" }, accion) : null),
    guia ? h("p", { class: "guia" }, guia) : null);
}

/* Paso numerado (solo cuando el orden importa). */
export function paso(numero, titulo, ayuda, ...hijos) {
  return h("section", { class: "paso" },
    h("h2", { class: "paso__titulo" }, numero ? h("span", { class: "paso__numero", "aria-hidden": "true" }, String(numero)) : null,
      h("span", {}, (numero ? "Paso " + numero + ": " : "") + titulo)),
    ayuda ? h("p", { class: "paso__ayuda" }, ayuda) : null,
    ...hijos);
}

/* Bloque plegado con lo que casi nunca hace falta tocar. */
export function opcional(resumen, ...hijos) {
  return h("details", { class: "opcional" },
    h("summary", {}, resumen),
    h("div", { class: "opcional__cuerpo" }, ...hijos));
}

/* Eliminar siempre va aparte, al final y lejos de «Guardar». */
export function zonaPeligro(texto, btn) {
  return h("section", { class: "zona-peligro" }, h("p", {}, texto), btn);
}

/* Lista vacía: explica qué hacer y ofrece el botón para hacerlo. */
export function vacio(texto, accion) {
  return h("div", { class: "vacio-guia" }, h("p", {}, texto), accion || null);
}

/* Barra de acciones de los editores: en el celular queda fija abajo y
   solo lleva lo principal (Guardar / Publicar). Lo demás va en «otras». */
export function barraAcciones(...principales) {
  return h("div", { class: "barra-acciones" }, ...principales);
}
export function otrasAcciones(...botones) {
  const lista = botones.flat().filter(Boolean);
  return lista.length ? h("div", { class: "otras-acciones" }, ...lista) : null;
}

/* ---------- Formularios ---------- */

export function campo(etiqueta, control, ayuda) {
  return h("label", { class: "campo" },
    h("span", { class: "campo__etiqueta" }, etiqueta),
    control,
    ayuda ? h("small", { class: "campo__ayuda" }, ayuda) : null
  );
}

export function opciones(select, lista, { vacio = "—", valor = "" } = {}) {
  vaciar(select, vacio === null ? null : h("option", { value: "" }, vacio),
    lista.map((o) => h("option", { value: o.valor }, o.texto)));
  select.value = valor || "";
  return select;
}

export function boton(texto, onclick, clase = "btn--sec", extra = {}) {
  return h("button", Object.assign({ class: "btn " + clase, type: "button", onclick }, extra), texto);
}

/* Ejecuta una acción mostrando "ocupado" en el botón y avisando errores. */
export async function conBoton(btn, accion, textoOcupado) {
  const original = btn.textContent;
  btn.disabled = true;
  if (textoOcupado) btn.textContent = textoOcupado;
  try {
    return await accion();
  } catch (e) {
    aviso(errorAmigable(e), "error");
    console.error(e);
    return undefined;
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

/* ---------- Textos ---------- */

export function slugify(texto) {
  return String(texto || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
}

export function fechaCorta(valor) {
  if (!valor) return "";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(valor + "T00:00:00") : new Date(valor);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
}

export function fechaHora(valor) {
  if (!valor) return "";
  const d = new Date(valor);
  return isNaN(d) ? "" : d.toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/* datetime-local ↔ ISO */
export function aLocal(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}
export function aISO(local) {
  return local ? new Date(local).toISOString() : null;
}

export const ESTADOS = {
  borrador: "Borrador",
  publicando: "Publicando…",
  publicada: "Publicada",
  despublicando: "Despublicando…"
};

export function etiquetaEstado(estado) {
  return h("span", { class: "estado estado--" + estado }, ESTADOS[estado] || estado);
}

export function errorAmigable(e) {
  const err = (e && e.causa) || e || {};
  const codigo = err.code || "";
  const msg = String((e && e.message) || err.message || e || "");
  if (codigo === "23505" || /duplicate key/.test(msg)) return "Ya existe otro registro con esa dirección (slug) o nombre. Cambialo y probá de nuevo.";
  if (codigo === "23503" || /foreign key/.test(msg)) return "No se puede eliminar: todavía lo usan partidos, noticias o coberturas. Cambiá o eliminá esos primero.";
  if (codigo === "23514" || /check constraint/.test(msg)) return "Algún dato no es válido (largo, formato o valores). Revisá el formulario.";
  if (codigo === "42501" || /row-level security|permission denied/.test(msg)) return "No tenés permiso para esta acción. Volvé a iniciar sesión.";
  if (/Failed to fetch|NetworkError|Fallo de red|Load failed/.test(msg)) return "Sin conexión. Revisá internet y probá de nuevo.";
  if (/JWT|session|token/i.test(msg)) return "La sesión venció. Volvé a iniciar sesión.";
  return msg || "Ocurrió un error inesperado.";
}
