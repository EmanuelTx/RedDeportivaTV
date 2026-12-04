/* =========================================================
   Panel RedDeportivaTV · PUBLICAR FOTOS (modo rápido)

   Tres pasos en una sola pantalla: campeonato → fotos → Publicar.
   Todo lo demás (fecha, categoría, fecha/jornada, partido, título) es
   opcional y tiene un valor sugerido.

   Usa la estructura que ya existe, sin registros de relleno:
   - sin partido ni jornada  → cobertura tipo «campeonato» (categoría opcional);
   - con una jornada existente → tipo «jornada»;
   - con un partido existente  → tipo «partido».
   Una referencia escrita a mano («Fecha 5») que no coincide con ninguna
   jornada se guarda en el título, que también usa el buscador.

   Seguridad de la subida:
   - el botón se bloquea al primer toque (no hay subidas dobles);
   - fotos repetidas: se reconocen por su contenido (SHA-256) y se suben una vez;
   - la cobertura se crea como borrador y recién se publica cuando TODAS las
     fotos elegidas están arriba (nunca queda publicada a medias);
   - si se corta internet, espera a que vuelva y sigue sola;
   - si se cierra la página, el panel ofrece continuar esa cobertura.
   ========================================================= */
import * as F from "../../js/admin/fotos-publicacion.js";
import { app, recargarCatalogos, opcCategorias, nombreCampeonato, nombreCategoria, etiquetaPartido } from "./estado.js";
import { h, vaciar, aviso, campo, boton, slugify, errorAmigable, confirmar, encabezado, paso } from "./ui.js";
// Mismos pasos numerados que el resto del panel (la clase rap-paso se conserva para el bloqueo).
const pasoRap = (...a) => { const s = paso(...a); s.classList.add("rap-paso"); return s; };
import { prepararFoto } from "./imagenes.js";

const CLAVE_PENDIENTE = "rdtv-rapida-pendiente";
const EN_PARALELO = 2;
const REINTENTOS = 2;
const OTRO = "__otro__";

const hoyISO = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
};
const fechaLarga = (iso) => {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("es", { day: "numeric", month: "long" }) +
    (d.getFullYear() !== new Date().getFullYear() ? " de " + d.getFullYear() : "");
};
const normal = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");

async function huella(archivo) {
  try {
    const buf = await archivo.arrayBuffer();
    const d = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch (_) {
    return archivo.name + ":" + archivo.size + ":" + archivo.lastModified;
  }
}

function leerPendiente() {
  try { return JSON.parse(localStorage.getItem(CLAVE_PENDIENTE) || "null"); } catch (_) { return null; }
}
function guardarPendiente(p) {
  try { if (p) localStorage.setItem(CLAVE_PENDIENTE, JSON.stringify(p)); else localStorage.removeItem(CLAVE_PENDIENTE); } catch (_) { /* sin espacio */ }
}

/* Campeonatos usados más recientemente (por las últimas coberturas). */
async function recientes() {
  const { data } = await app.sb.from("albumes").select("campeonato_id, creado_en")
    .not("campeonato_id", "is", null).order("creado_en", { ascending: false }).limit(60);
  const ids = [];
  for (const r of data || []) if (!ids.includes(r.campeonato_id)) ids.push(r.campeonato_id);
  for (const c of app.cat.campeonatos) if (!ids.includes(c.id)) ids.push(c.id);
  return ids.filter((id) => app.cat.campeonatos.some((c) => c.id === id)).slice(0, 4);
}

export async function vista(main, params) {
  await recargarCatalogos();
  const pendiente = leerPendiente();
  let continuar = null;
  if (params[0] === "continuar" && pendiente) {
    const { data } = await app.sb.from("albumes").select("*").eq("id", pendiente.id).maybeSingle();
    if (data && data.estado === "borrador") continuar = data;
    else guardarPendiente(null);
  }
  return pantalla(main, { continuar, pendiente: continuar ? null : pendiente });
}

async function pantalla(main, { continuar, pendiente }) {
  /* ---------- Estado ---------- */
  let album = continuar;                       // cobertura ya creada (borrador)
  const subidas = new Set((continuar && leerPendiente()?.huellas) || []); // huellas ya subidas
  let elegidas = [];                           // [{ archivo, huella, url, estado, error }]
  let portadaHuella = null;
  let ocupado = false;
  let tituloManual = Boolean(continuar);

  /* ---------- Paso 1: campeonato ---------- */
  const ids = await recientes();
  let campeonatoId = continuar ? continuar.campeonato_id : null;
  const chips = h("div", { class: "rap-opciones", role: "radiogroup", "aria-label": "Campeonato" });
  const todos = h("select", { "aria-label": "Todos los campeonatos" });
  const nuevoNombre = h("input", { type: "text", maxlength: 120, placeholder: "Nombre del campeonato nuevo", autocomplete: "off" });
  const zonaOtro = h("div", { class: "rap-otro", hidden: true },
    campo("Elegí de la lista", todos),
    campo("O escribí uno nuevo", nuevoNombre, "Se crea al publicar. Las categorías se agregan después si hacen falta."));

  function pintarChips() {
    vaciar(chips,
      ids.map((id) => h("button", {
        type: "button", class: "rap-opcion" + (campeonatoId === id && zonaOtro.hidden ? " rap-opcion--activa" : ""),
        role: "radio", "aria-checked": String(campeonatoId === id && zonaOtro.hidden),
        onclick: () => { zonaOtro.hidden = true; nuevoNombre.value = ""; elegirCampeonato(id); }
      }, nombreCampeonato(id))),
      h("button", {
        type: "button", class: "rap-opcion" + (!zonaOtro.hidden ? " rap-opcion--activa" : ""),
        role: "radio", "aria-checked": String(!zonaOtro.hidden),
        onclick: () => { zonaOtro.hidden = false; pintarChips(); todos.focus(); }
      }, ids.length ? "Otro o nuevo" : "Elegir o crear"));
  }
  vaciar(todos, h("option", { value: "" }, "— Elegí —"),
    app.cat.campeonatos.map((c) => h("option", { value: c.id }, c.nombre + (c.temporada ? " (" + c.temporada + ")" : ""))));
  todos.addEventListener("change", () => { if (todos.value) { nuevoNombre.value = ""; elegirCampeonato(todos.value); } });
  nuevoNombre.addEventListener("input", () => { if (nuevoNombre.value.trim()) { todos.value = ""; campeonatoId = null; pintarDependientes(); sugerirTitulo(); } });

  function elegirCampeonato(id) {
    campeonatoId = id;
    if (!ids.includes(id)) { zonaOtro.hidden = false; todos.value = id; }
    pintarChips();
    pintarDependientes();
    sugerirTitulo();
  }

  /* ---------- Más datos (opcionales) ---------- */
  const fecha = h("input", { type: "date", value: continuar ? continuar.fecha || hoyISO() : hoyISO(), max: "2100-12-31" });
  const categoria = h("select");
  const categoriaNueva = h("input", { type: "text", maxlength: 80, placeholder: "Ej. Senior, C-2005", hidden: true, "aria-label": "Categoría nueva" });
  const referencia = h("input", { type: "text", maxlength: 60, placeholder: "Ej. Fecha 5, Final, Inauguración", list: "rap-jornadas", autocomplete: "off" });
  const listaJornadas = h("datalist", { id: "rap-jornadas" });
  const partido = h("select");
  const filaPartido = campo("Partido (si las fotos son de un solo partido ya cargado)", partido);
  const titulo = h("input", { type: "text", required: true, maxlength: 160 });

  function pintarDependientes() {
    const cats = campeonatoId ? opcCategorias(campeonatoId) : [];
    const antes = categoria.value;
    vaciar(categoria, h("option", { value: "" }, "— Ninguna —"),
      cats.map((c) => h("option", { value: c.valor }, c.texto)),
      h("option", { value: OTRO }, "+ Otra categoría…"));
    categoria.value = cats.some((c) => c.valor === antes) ? antes : "";
    categoriaNueva.hidden = categoria.value !== OTRO;
    const js = app.cat.jornadas.filter((j) => j.campeonato_id === campeonatoId && (!categoria.value || categoria.value === OTRO || j.categoria_id === categoria.value));
    vaciar(listaJornadas, [...new Set(js.map((j) => j.nombre))].map((n) => h("option", { value: n })));
    pintarPartidos();
  }
  function jornadaCoincidente() {
    const r = normal(referencia.value);
    if (!r || !campeonatoId) return null;
    const cat = categoria.value && categoria.value !== OTRO ? categoria.value : null;
    const js = app.cat.jornadas.filter((j) => j.campeonato_id === campeonatoId && normal(j.nombre) === r && (!cat || j.categoria_id === cat));
    return js.length === 1 ? js[0] : null;
  }
  let conCobertura = new Set();
  function pintarPartidos() {
    const j = jornadaCoincidente();
    const cat = categoria.value && categoria.value !== OTRO ? categoria.value : null;
    const ps = campeonatoId ? app.cat.partidos.filter((p) => p.campeonato_id === campeonatoId && !conCobertura.has(p.id)
      && (!cat || p.categoria_id === cat) && (!j || p.jornada_id === j.id)) : [];
    const antes = partido.value;
    vaciar(partido, h("option", { value: "" }, "— Varios o ninguno —"),
      ps.slice(0, 80).map((p) => h("option", { value: p.id }, etiquetaPartido(p))));
    partido.value = ps.some((p) => p.id === antes) ? antes : "";
    filaPartido.hidden = !ps.length;
  }
  categoria.addEventListener("change", () => {
    categoriaNueva.hidden = categoria.value !== OTRO;
    if (!categoriaNueva.hidden) categoriaNueva.focus();
    pintarDependientes(); sugerirTitulo();
  });
  categoriaNueva.addEventListener("input", sugerirTitulo);
  referencia.addEventListener("input", () => { pintarPartidos(); sugerirTitulo(); });
  partido.addEventListener("change", sugerirTitulo);
  fecha.addEventListener("change", sugerirTitulo);
  titulo.addEventListener("input", () => { tituloManual = Boolean(titulo.value.trim()); });

  function partidoElegido() { return app.cat.partidos.find((p) => p.id === partido.value) || null; }
  function nombreCampeonatoActual() { return campeonatoId ? nombreCampeonato(campeonatoId) : nuevoNombre.value.trim(); }
  function nombreCategoriaActual() {
    if (categoria.value === OTRO) return categoriaNueva.value.trim();
    return categoria.value ? nombreCategoria(categoria.value) : "";
  }
  function sugerirTitulo() {
    if (tituloManual) return;
    const p = partidoElegido();
    titulo.value = p ? p.equipo_local + " vs. " + p.equipo_visitante
      : [nombreCampeonatoActual(), nombreCategoriaActual(), referencia.value.trim(), fechaLarga(fecha.value)].filter(Boolean).join(" · ");
  }

  /* ---------- Paso 2: fotos ---------- */
  const entrada = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", multiple: true, class: "oculto", id: "rapFotos" });
  const elegir = h("label", { class: "btn btn--sec rap-elegir", for: "rapFotos" }, "Elegir fotos");
  const grilla = h("div", { class: "rap-miniaturas" });
  const cuenta = h("p", { class: "rap-cuenta", "aria-live": "polite" });

  entrada.addEventListener("change", async () => {
    const archivos = [...entrada.files];
    entrada.value = "";
    if (!archivos.length) return;
    cuenta.textContent = "Revisando " + archivos.length + " foto(s)…";
    let repetidas = 0;
    let invalidas = 0;
    for (const archivo of archivos) {
      if (!F.TIPOS_PERMITIDOS.includes(archivo.type) && !/\.(jpe?g|png|webp)$/i.test(archivo.name)) { invalidas++; continue; }
      const hu = await huella(archivo);
      if (elegidas.some((e) => e.huella === hu)) { repetidas++; continue; }
      elegidas.push({ archivo, huella: hu, url: URL.createObjectURL(archivo), estado: subidas.has(hu) ? "ok" : "pendiente", error: "" });
    }
    if (!portadaHuella && elegidas.length) portadaHuella = elegidas[0].huella;
    pintarFotos();
    if (repetidas) aviso(repetidas === 1 ? "Una foto estaba repetida: se usa una sola vez." : repetidas + " fotos estaban repetidas: se usa una sola vez cada una.");
    if (invalidas) aviso(invalidas + " archivo(s) no son fotos JPG, PNG o WebP y se dejaron afuera.", "error");
  });

  function pintarFotos() {
    const ok = elegidas.filter((e) => e.estado === "ok").length;
    vaciar(grilla, elegidas.map((e) => h("div", { class: "rap-mini" + (e.huella === portadaHuella ? " rap-mini--portada" : "") + " rap-mini--" + e.estado },
      h("button", {
        type: "button", class: "rap-mini__foto", disabled: ocupado,
        "aria-label": e.huella === portadaHuella ? "Foto de portada" : "Usar como portada",
        onclick: () => { portadaHuella = e.huella; pintarFotos(); }
      }, h("img", { src: e.url, alt: "" })),
      e.huella === portadaHuella ? h("span", { class: "rap-mini__sello" }, "Portada") : null,
      e.estado === "ok" ? h("span", { class: "rap-mini__ok", "aria-label": "Subida" }, "✓") : null,
      e.estado === "error" ? h("span", { class: "rap-mini__error", title: e.error }, "!") : null,
      ocupado || e.estado === "ok" ? null : h("button", {
        type: "button", class: "rap-mini__quitar", "aria-label": "Quitar esta foto",
        onclick: () => { URL.revokeObjectURL(e.url); elegidas = elegidas.filter((x) => x !== e); if (portadaHuella === e.huella) portadaHuella = elegidas[0] ? elegidas[0].huella : null; pintarFotos(); }
      }, "×"))));
    const n = elegidas.length;
    cuenta.textContent = n ? n + (n === 1 ? " foto elegida" : " fotos elegidas") + (ok ? " · " + ok + " ya subida(s)" : "") + ". Tocá una para hacerla portada." : "";
    elegir.textContent = n ? "Agregar más fotos" : "Elegir fotos";
    publicarBtn.textContent = n ? "Publicar " + n + (n === 1 ? " foto" : " fotos") : "Publicar";
  }

  /* ---------- Paso 3: publicar ---------- */
  const publicarBtn = h("button", { class: "btn btn--primary", type: "submit" }, "Publicar");
  const borradorBtn = h("button", { class: "btn btn--sec", type: "button" }, "Guardar sin publicar");
  const estado = h("section", { class: "rap-estado", hidden: true, "aria-live": "polite" });

  const form = h("form", { class: "form rap" },
    pasoRap(1, "¿De qué campeonato son?", null, chips, zonaOtro),
    pasoRap(2, "Elegí las fotos", "Podés elegir varias juntas desde la galería.", entrada, elegir, cuenta, grilla),
    pasoRap(3, "Revisá el título y publicá", null,
      campo("Título", titulo, "Se arma solo. Podés cambiarlo."),
      h("details", { class: "rap-mas" },
        h("summary", {}, "Más datos (opcional): fecha, categoría, jornada, partido"),
        h("div", { class: "rap-mas__cuerpo" },
          campo("Fecha del partido o evento", fecha, "Hoy, si no la cambiás."),
          campo("Categoría", h("div", {}, categoria, categoriaNueva)),
          campo("Fecha o jornada", referencia, "Escribila como quieras: «Fecha 5», «Semifinal». No hace falta crearla antes."),
          listaJornadas,
          filaPartido))),
    estado,
    h("div", { class: "acciones rap-acciones" }, publicarBtn),
    h("div", { class: "rap-secundario" }, borradorBtn, h("small", { class: "campo__ayuda" }, "Sube las fotos y las deja guardadas para publicarlas después.")));

  /* ---------- Proceso ---------- */
  function mostrarEstado(...hijos) { estado.hidden = false; vaciar(estado, ...hijos); }
  function bloquear(si) {
    ocupado = si;
    for (const el of form.querySelectorAll("input, select, button, textarea")) if (!estado.contains(el)) el.disabled = si;
    elegir.classList.toggle("rap-elegir--bloqueado", si);
    pintarFotos();
  }
  const esperarConexion = () => new Promise((ok) => {
    if (navigator.onLine !== false) return ok();
    window.addEventListener("online", () => ok(), { once: true });
  });

  async function asegurarCampeonato() {
    if (campeonatoId) return campeonatoId;
    const nombre = nuevoNombre.value.trim();
    if (!nombre) throw new Error("Elegí el campeonato (paso 1).");
    const existente = app.cat.campeonatos.find((c) => normal(c.nombre) === normal(nombre));
    if (existente) return (campeonatoId = existente.id);
    for (let intento = 0; intento < 5; intento++) {
      const slug = slugify(nombre) + (intento ? "-" + (intento + 1) : "");
      const { data, error } = await app.sb.from("campeonatos").insert({ nombre, slug, temporada: String(new Date().getFullYear()) }).select("*").single();
      if (!error) { app.cat.campeonatos.push(data); campeonatoId = data.id; return data.id; }
      if (error.code !== "23505") throw error;
    }
    throw new Error("No se pudo crear el campeonato: ya existe uno con una dirección parecida.");
  }
  async function asegurarCategoria() {
    if (categoria.value !== OTRO) return categoria.value || null;
    const nombre = categoriaNueva.value.trim();
    if (!nombre) return null;
    const existente = app.cat.categorias.find((c) => c.campeonato_id === campeonatoId && normal(c.nombre) === normal(nombre));
    if (existente) return existente.id;
    const base = slugify(nombreCampeonato(campeonatoId) + " " + nombre);
    for (let intento = 0; intento < 5; intento++) {
      const { data, error } = await app.sb.from("categorias").insert({ campeonato_id: campeonatoId, nombre, slug: base + (intento ? "-" + (intento + 1) : "") }).select("*").single();
      if (!error) { app.cat.categorias.push(data); return data.id; }
      if (error.code !== "23505") throw error;
    }
    throw new Error("No se pudo crear la categoría.");
  }

  async function crearCobertura() {
    if (album) return album;
    const campId = await asegurarCampeonato();
    const catId = await asegurarCategoria();
    sugerirTitulo();
    const p = partidoElegido();
    const j = p ? null : jornadaCoincidente();
    const datos = {
      tipo: p ? "partido" : j ? "jornada" : "campeonato",
      titulo: titulo.value.trim(),
      descripcion: null,
      visible: false,
      estado_fotos: "preparacion",
      estado_video: "no_aplica",
      partido_id: p ? p.id : null,
      jornada_id: j ? j.id : null,
      campeonato_id: campId,
      categoria_id: p ? p.categoria_id : j ? j.categoria_id : catId,
      fecha: p && p.fecha ? p.fecha : fecha.value || hoyISO()
    };
    const conCamp = normal(datos.titulo).includes(normal(nombreCampeonato(campId)));
    const base = slugify((conCamp ? "" : nombreCampeonato(campId) + " ") + datos.titulo + (datos.titulo.match(/d{4}/) ? "" : " " + datos.fecha)).slice(0, 100).replace(/-+$/, "");
    for (let intento = 0; intento < 6; intento++) {
      datos.slug = base + (intento ? "-" + (intento + 1) : "");
      const { data, error } = await app.sb.from("albumes").insert(datos).select("*").single();
      if (!error) { album = data; break; }
      if (error.code !== "23505") throw error;
      if (/albumes_un_partido/.test(error.message || "")) throw new Error("Ese partido ya tiene una cobertura. Abrila desde «Mis coberturas» para agregar fotos.");
    }
    if (!album) throw new Error("No se pudo crear la cobertura: ya existe otra con un título muy parecido. Cambiá el título.");
    guardarPendiente({ id: album.id, titulo: album.titulo, huellas: [...subidas], total: elegidas.length });
    return album;
  }

  async function subirUna(e, barra) {
    for (let intento = 0; intento <= REINTENTOS; intento++) {
      await esperarConexion();
      try {
        e.estado = "subiendo";
        const foto = await prepararFoto(e.archivo, { conservarOriginal: false });
        const orden = (elegidas.indexOf(e) + 1) * 10 + (subidasPrevias * 10);
        const nueva = await F.subirFotoAlbum(app.sb, album.id, foto, { orden });
        e.estado = "ok";
        e.path = nueva.path;
        subidas.add(e.huella);
        guardarPendiente({ id: album.id, titulo: album.titulo, huellas: [...subidas], total: elegidas.length });
        barra();
        return;
      } catch (err) {
        e.error = errorAmigable(err);
        if (/no es una imagen|no se pudo procesar|formato/i.test(e.error) || intento === REINTENTOS) { e.estado = "error"; barra(); return; }
        await new Promise((r) => setTimeout(r, 1500 * (intento + 1)));
      }
    }
  }

  let subidasPrevias = 0;
  async function procesar(publicar) {
    if (ocupado) return;
    if (!campeonatoId && !nuevoNombre.value.trim()) { aviso("Elegí el campeonato (paso 1).", "error"); chips.querySelector("button")?.focus(); return; }
    if (!elegidas.length && !(album && subidas.size)) { aviso("Elegí al menos una foto (paso 2).", "error"); elegir.focus(); return; }
    if (!titulo.value.trim()) sugerirTitulo();
    bloquear(true);
    window.addEventListener("beforeunload", avisarSalida);
    const progreso = h("div", { class: "rap-progreso", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100 }, h("span"));
    const texto = h("p", { class: "rap-progreso__texto" });
    const actualizar = () => {
      const ok = elegidas.filter((e) => e.estado === "ok").length;
      const mal = elegidas.filter((e) => e.estado === "error").length;
      const pct = elegidas.length ? Math.round((ok / elegidas.length) * 100) : 100;
      progreso.firstChild.style.width = pct + "%";
      progreso.setAttribute("aria-valuenow", String(pct));
      texto.textContent = ok + " de " + elegidas.length + " subidas" + (mal ? " · " + mal + " con error" : "") +
        (navigator.onLine === false ? " · Sin conexión: sigue sola cuando vuelva internet." : "");
      pintarFotos();
    };
    const offline = () => actualizar();
    window.addEventListener("offline", offline);
    window.addEventListener("online", offline);
    try {
      mostrarEstado(h("h2", {}, "Subiendo fotos"), progreso, texto,
        h("p", { class: "nota" }, "No cierres esta página hasta que termine. Lo que ya subió queda guardado."));
      await crearCobertura();
      if (!subidasPrevias) {
        const { count } = await app.sb.from("fotos").select("id", { count: "exact", head: true }).eq("album_id", album.id);
        subidasPrevias = count || 0;
      }
      actualizar();
      // Subir de a EN_PARALELO
      const cola = elegidas.filter((e) => e.estado !== "ok");
      await Promise.all(Array.from({ length: EN_PARALELO }, async () => {
        while (cola.length) await subirUna(cola.shift(), actualizar);
      }));
      // Portada: la elegida; si no subió, la primera que sí
      const elegida = elegidas.find((e) => e.huella === portadaHuella && e.path) || elegidas.find((e) => e.path);
      if (elegida && album.portada_path !== elegida.path) {
        const { data } = await app.sb.from("albumes").update({ portada_path: elegida.path }).eq("id", album.id).select("*").single();
        if (data) album = data;
      } else if (!album.portada_path) {
        const { data: primera } = await app.sb.from("fotos").select("path").eq("album_id", album.id).order("orden").limit(1).maybeSingle();
        if (primera) { const { data } = await app.sb.from("albumes").update({ portada_path: primera.path }).eq("id", album.id).select("*").single(); if (data) album = data; }
      }
      const fallidas = elegidas.filter((e) => e.estado === "error");
      if (fallidas.length) return mostrarFallidas(fallidas, publicar);
      if (!publicar) return terminado(false);
      await publicarAhora();
    } catch (err) {
      console.error(err);
      mostrarEstado(h("h2", {}, "No se pudo terminar"), h("p", { class: "error" }, errorAmigable(err)),
        h("p", { class: "nota" }, album ? "La cobertura quedó guardada como borrador con lo que ya subió. No se publicó nada a medias." : "No se guardó nada todavía."),
        h("div", { class: "acciones" }, boton("Intentar de nuevo", () => procesar(publicar), "btn--primary")));
      bloquear(false);
      lockSiCreado();
    } finally {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", offline);
      window.removeEventListener("beforeunload", avisarSalida);
    }
  }
  // Una vez creada la cobertura, el campeonato y los datos ya no se cambian desde acá.
  function lockSiCreado() {
    if (!album) return;
    for (const el of form.querySelectorAll(".rap-paso:first-of-type button, .rap-paso:first-of-type select, .rap-paso:first-of-type input, .rap-mas select, .rap-mas input")) el.disabled = true;
    titulo.disabled = true;
  }

  function mostrarFallidas(fallidas, publicar) {
    const ok = elegidas.filter((e) => e.estado === "ok").length;
    mostrarEstado(h("h2", {}, fallidas.length === 1 ? "Una foto no se pudo subir" : fallidas.length + " fotos no se pudieron subir"),
      h("ul", { class: "rap-errores" }, fallidas.map((e) => h("li", {}, e.archivo.name + ": " + e.error))),
      h("p", { class: "nota" }, "Todavía no se publicó nada. Las " + ok + " fotos que sí subieron quedaron guardadas."),
      h("div", { class: "acciones" },
        ok && publicar ? boton("Publicar solo las " + ok + " que subieron", async (ev) => {
          ev.target.disabled = true;
          for (const e of fallidas) { URL.revokeObjectURL(e.url); }
          elegidas = elegidas.filter((e) => e.estado === "ok");
          await procesar(true);
        }, "btn--sec") : null,
        boton("Reintentar " + (fallidas.length === 1 ? "la que falló" : "las que fallaron"), () => {
          for (const e of fallidas) { e.estado = "pendiente"; e.error = ""; }
          procesar(publicar);
        }, "btn--primary")));
    bloquear(false);
    lockSiCreado();
  }

  async function publicarAhora() {
    mostrarEstado(h("h2", {}, "Publicando…"), h("p", { class: "nota" }, "Pasando las fotos a la web."));
    const { data, error } = await app.sb.from("albumes").update({ estado_fotos: "disponible", visible: true }).eq("id", album.id).select("*").single();
    if (error) throw error;
    album = data;
    await F.publicar(app.sb, "albumes", album.id, {
      alProgresar: (hechos, total) => { if (total) estado.querySelector(".nota").textContent = "Pasando las fotos a la web: " + hechos + " de " + total + " archivos…"; }
    });
    terminado(true);
  }

  function terminado(publicada) {
    guardarPendiente(null);
    const url = location.origin + "/coberturas/" + album.slug;
    const total = elegidas.filter((e) => e.estado === "ok").length || subidas.size;
    for (const e of elegidas) URL.revokeObjectURL(e.url);
    vaciar(main,
      h("section", { class: "rap-listo" + (publicada ? "" : " rap-listo--borrador"), role: "status" },
        h("p", { class: "rap-listo__marca", "aria-hidden": "true" }, publicada ? "✓" : "•"),
        h("h1", {}, publicada ? "¡Publicada!" : "Guardada sin publicar"),
        h("p", {}, "«" + album.titulo + "» " + (publicada ? "ya se ve en la web con " : "quedó como borrador con ") + total + (total === 1 ? " foto." : " fotos.")),
        h("div", { class: "rap-listo__botones" },
          publicada ? h("a", { class: "btn btn--primary", href: "/coberturas/" + album.slug, target: "_blank", rel: "noopener" }, "Ver la cobertura en la web") : null,
          publicada ? h("a", { class: "btn btn--whatsapp-mini btn", href: "https://wa.me/?text=" + encodeURIComponent(album.titulo + " " + url), target: "_blank", rel: "noopener" }, "Compartir por WhatsApp") : null,
          h("a", { class: "btn btn--sec", href: "#/coberturas/" + album.id }, publicada ? "Corregir o agregar fotos" : "Abrir para revisar y publicar"),
          h("a", { class: "btn btn--sec", href: "#/inicio" }, "Volver al inicio"),
          h("button", { class: "btn btn--sec", type: "button", onclick: () => vista(main, []) }, "Publicar otras fotos"))));
    main.focus({ preventScroll: false });
    window.scrollTo(0, 0);
  }

  function avisarSalida(ev) { ev.preventDefault(); ev.returnValue = ""; }

  form.addEventListener("submit", (ev) => { ev.preventDefault(); procesar(true); });
  borradorBtn.addEventListener("click", () => procesar(false));

  /* ---------- Pantalla ---------- */
  const avisoPendiente = pendiente ? h("div", { class: "alerta alerta--suave" },
    h("span", {}, "Tenés una cobertura sin terminar: «" + pendiente.titulo + "»."),
    h("a", { class: "btn btn--primary", href: "#/publicar/continuar" }, "Continuar"),
    boton("Ya no", async () => {
      if (await confirmar("¿Dejar de mostrar este aviso? La cobertura queda guardada como borrador en «Mis coberturas».", { aceptar: "Sí, ocultar" })) {
        guardarPendiente(null); avisoPendiente.remove();
      }
    })) : null;

  vaciar(main,
    encabezado({
      titulo: continuar ? "Continuar: " + continuar.titulo : "Publicar fotos",
      volver: { href: "#/inicio", texto: "Volver al inicio" },
      guia: continuar ? null : "Tres pasos: elegí el campeonato, elegí las fotos y tocá «Publicar»."
    }),
    continuar ? h("p", { class: "nota" }, "Ya hay " + subidas.size + " foto(s) subidas en esta cobertura. Elegí de nuevo las que faltaban: las repetidas no se suben dos veces.") : null,
    avisoPendiente,
    form);

  // Partidos que ya tienen cobertura (no se ofrecen)
  app.sb.from("albumes").select("partido_id").not("partido_id", "is", null).then(({ data }) => {
    conCobertura = new Set((data || []).map((x) => x.partido_id));
    pintarPartidos();
  });

  if (continuar) {
    titulo.value = continuar.titulo;
    elegirCampeonato(continuar.campeonato_id);
    lockSiCreado();
  } else {
    pintarChips();
    pintarDependientes();
  }
  pintarFotos();
}
