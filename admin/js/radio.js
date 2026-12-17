/* =========================================================
   Panel RedDeportivaTV · Radio en vivo
   Lo de todos los días, arriba y en orden de uso:
     1. ¿Está al aire? (lo confirma el servidor de audio, no un botón)
     2. Qué partido se transmite (los campeonatos y partidos de siempre)
     3. Marcador y tiempo
   Lo que se toca una vez, plegado más abajo: patrocinadores, estadísticas,
   escudos, servidor de audio y claves para RDTV Broadcast Studio.
   La base valida todo de nuevo (M8): esto solo ayuda a cargar bien.
   ========================================================= */
import { app, recargarCatalogos, partidoPorId, opcCampeonatos, opcCategorias, opcJornadas, opcPartidos } from "./estado.js";
import { h, vaciar, aviso, campo, opciones, boton, conBoton, encabezado, opcional, confirmar, dialogo, errorAmigable, fechaHora, fechaCorta } from "./ui.js";

const BUCKET = "radio-medios";
const TIPOS = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" };
const clave = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();
const imagen = (ruta) => (ruta ? "/img/radio/" + ruta : null);
const dos = (n) => String(n).padStart(2, "0");
const reloj = (s) => dos(Math.floor(s / 60)) + ":" + dos(s % 60);

let temporizador = null;

/* Achica la imagen (escudos y logos se ven chicos) y conserva la transparencia. */
async function prepararLogo(archivo, lado = 400) {
  if (!TIPOS[archivo.type]) throw new Error("Usá una imagen PNG, WebP o JPG.");
  const bmp = await createImageBitmap(archivo);
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(bmp.width * escala); lienzo.height = Math.round(bmp.height * escala);
  lienzo.getContext("2d").drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  const tipo = archivo.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  let blob = await new Promise((r) => lienzo.toBlob(r, tipo, 0.9));
  if (!blob || !TIPOS[blob.type]) blob = await new Promise((r) => lienzo.toBlob(r, "image/png"));  // Safari no exporta WebP
  if (blob.size > 1024 * 1024) throw new Error("La imagen pesa demasiado aun achicada. Probá con otra.");
  return blob;
}
async function subirImagen(carpeta, archivo) {
  const blob = await prepararLogo(archivo);
  const ruta = carpeta + "/" + crypto.randomUUID() + "." + TIPOS[blob.type];
  const { error } = await app.sb.storage.from(BUCKET).upload(ruta, blob, { contentType: blob.type, upsert: false });
  if (error) throw error;
  return ruta;
}
const borrarImagen = (ruta) => (ruta ? app.sb.storage.from(BUCKET).remove([ruta]).catch(() => {}) : null);

async function leerRadio() {
  const { data, error } = await app.sb.from("radio").select("*").eq("id", 1).single();
  if (error) throw error;
  return data;
}
async function cambiarRadio(cambios) {
  const { data, error } = await app.sb.from("radio").update({ ...cambios, actualizado_por: "panel" }).eq("id", 1).select("*").single();
  if (error) throw error;
  return data;
}

export async function vista(main) {
  clearInterval(temporizador);
  if (!app.cat.campeonatos.length) await recargarCatalogos().catch(() => {});
  let r;
  try { r = await leerRadio(); } catch (e) {
    vaciar(main, encabezado({ titulo: "Radio en vivo" }),
      h("p", { class: "error" }, /radio/.test(e.message || "") ? "La radio todavía no está instalada en la base de datos (falta la actualización M8)." : errorAmigable(e)));
    return;
  }
  let escudos = [];
  const zonaEstado = h("section", { class: "bloque rd-estado", "aria-live": "polite" });
  const zonaPartido = h("section", { class: "bloque" });
  const zonaMarcador = h("section", { class: "bloque" });
  const zonaPatro = h("div");
  const zonaEstad = h("div");
  const zonaClaves = h("div");
  const zonaTecnica = h("div");

  vaciar(main,
    encabezado({ titulo: "Radio en vivo", guia: "Elegí el partido y prendé la radio. La web muestra «En vivo» solo cuando el servidor de audio confirma que está recibiendo sonido." }),
    zonaEstado, zonaPartido, zonaMarcador,
    opcional("Patrocinadores de la radio", zonaPatro),
    opcional("Estadísticas de audiencia", zonaEstad),
    opcional("Servidor de audio (se configura una vez)", zonaTecnica),
    opcional("Claves para RDTV Broadcast Studio", zonaClaves),
    h("section", { class: "bloque" }, h("h2", { text: "Vista previa" }),
      h("p", { class: "nota" }, "Así se ve la página de la radio. Para escucharla, tocá ▶ adentro."),
      h("div", { class: "rd-previa" }, h("iframe", { src: "/radio/", title: "Vista previa de la radio", loading: "lazy" }))));

  const cargarEscudos = async () => {
    const { data } = await app.sb.from("escudos").select("*");
    escudos = data || [];
  };
  const escudoDe = (equipo, campeonatoId) =>
    escudos.find((e) => clave(e.equipo) === clave(equipo) && e.campeonato_id === campeonatoId)
    || escudos.find((e) => clave(e.equipo) === clave(equipo) && !e.campeonato_id) || null;
  const nombres = () => {
    const p = partidoPorId(r.partido_id);
    return { local: r.local || (p && p.equipo_local) || "", visitante: r.visitante || (p && p.equipo_visitante) || "", campeonato: p ? p.campeonato_id : null };
  };

  /* ---------- 1. Estado ---------- */
  async function pintarEstado() {
    let pub = null;
    try { pub = (await (await fetch("/api/en-vivo", { cache: "no-store" })).json()).radio; } catch (_) { /* sin datos */ }
    const recibe = Boolean(pub && pub.al_aire); // M10: lo confirma el sondeo de la base o, si no responde, Broadcast Studio
    let titulo, texto, clase;
    if (!r.habilitada) { titulo = "Radio apagada"; clase = "rd-estado--off"; texto = "La web no muestra la radio. Prendela cuando empiece la transmisión."; }
    else if (!r.audio_url) { titulo = "Falta configurar el servidor"; clase = "rd-estado--alerta"; texto = "Cargá la dirección del audio en «Servidor de audio»."; }
    else if (recibe) { titulo = "Al aire"; clase = "rd-estado--vivo"; texto = "El servidor está recibiendo el audio y la web muestra «Escuchar en vivo»."; }
    else if (pub && pub.servidor === "error") { titulo = "No se puede consultar el servidor"; clase = "rd-estado--alerta"; texto = "El servidor de audio no responde. La web no muestra «En vivo» hasta que responda."; }
    else { titulo = "Prendida, esperando el audio"; clase = "rd-estado--espera"; texto = "Todavía no llega sonido desde vMix (o el programa que emite). Cuando llegue, la web lo muestra sola."; }
    const minutos = recibe && pub.inicio ? Math.max(0, Math.round((Date.now() - new Date(pub.inicio)) / 60000)) : null;
    const latido = r.encoder_latido ? Math.round((Date.now() - new Date(r.encoder_latido)) / 1000) : null;
    // M9 · qué computadora controla la emisión (si la base todavía no tiene M9, no se muestra nada).
    let emisor = null;
    try { const { data, error } = await app.sb.rpc("radio_emisor"); if (!error) emisor = data; } catch (_) { /* sin M9 */ }
    const filaEmisor = emisor && emisor.vigente ? h("div", { class: "rd-emisor" },
      h("p", {}, h("strong", {}, "Emitiendo desde: " + (emisor.nombre || "una computadora sin nombre")),
        h("span", { class: "nota" }, " · último aviso hace " + Math.max(0, Math.round((Date.now() - new Date(emisor.latido)) / 1000)) + " s" + (emisor.clave ? " · clave «" + emisor.clave + "»" : ""))),
      boton("Liberar", (ev) => conBoton(ev.currentTarget, async () => {
        if (!(await confirmar("«" + (emisor.nombre || "Esa computadora") + "» deja de controlar la radio y otra puede tomarla sin confirmar. El audio que ya sale no se corta. Usalo solo si esa computadora no va a volver. ¿Liberar?", { aceptar: "Liberar", peligro: true }))) return;
        const { error: e } = await app.sb.rpc("radio_liberar_control"); if (e) throw e;
        aviso("Control liberado."); pintarEstado();
      }), "btn--sec btn--mini")) : null;
    const marcaEntorno = emisor && emisor.entorno === "pruebas" ? h("p", { class: "rd-entorno" }, "Base de PRUEBAS: las claves empiezan con rdtvp_ y no sirven en la web pública.") : null;
    const interruptor = boton(r.habilitada ? "Apagar la radio" : "Prender la radio", (ev) => conBoton(ev.currentTarget, async () => {
      if (r.habilitada && !(await confirmar("La web deja de mostrar la radio y quien esté escuchando deja de oírla. ¿Apagar?", { aceptar: "Apagar", peligro: true }))) return;
      r = await cambiarRadio({ habilitada: !r.habilitada });
      aviso(r.habilitada ? "Radio prendida." : "Radio apagada.");
      pintarEstado();
    }), r.habilitada ? "btn--sec" : "btn--primary");
    vaciar(zonaEstado,
      h("div", { class: "rd-estado__fila " + clase },
        h("span", { class: "rd-estado__luz", "aria-hidden": "true" }),
        h("div", {}, h("h2", { text: titulo }), h("p", { class: "nota" }, texto)),
        interruptor),
      h("dl", { class: "rd-cifras" },
        h("div", {}, h("dt", {}, "Recibe audio"), h("dd", {}, recibe ? "Sí" : "No")),
        h("div", {}, h("dt", {}, "Oyentes ahora"), h("dd", {}, recibe && pub.oyentes != null ? String(pub.oyentes) : "—")),
        h("div", {}, h("dt", {}, "Tiempo al aire"), h("dd", {}, minutos != null ? (minutos >= 60 ? Math.floor(minutos / 60) + " h " + (minutos % 60) + " min" : minutos + " min") : "—")),
        h("div", {}, h("dt", {}, "Calidad"), h("dd", {}, r.calidad_kbps + " kbps"))),
      latido != null && latido < 600 ? h("p", { class: "nota" }, "Broadcast Studio avisó hace " + latido + " s" + (r.encoder_estado ? ": " + r.encoder_estado : ".")) : null,
      filaEmisor, marcaEntorno);
  }

  /* ---------- 2. Partido ---------- */
  function pintarPartido() {
    const p0 = partidoPorId(r.partido_id);
    const camp = opciones(h("select"), opcCampeonatos(), { vacio: "— Elegí el campeonato —", valor: p0 ? p0.campeonato_id : "" });
    const cat = h("select"); const jor = h("select"); const par = h("select");
    const local = h("input", { type: "text", maxlength: 80, value: r.local || "" });
    const visit = h("input", { type: "text", maxlength: 80, value: r.visitante || "" });
    const titulo = h("input", { type: "text", maxlength: 120, value: r.titulo || "", placeholder: "Ej.: Previa de la final" });
    const video = h("input", { type: "url", maxlength: 300, value: r.video_url || "", placeholder: "Si lo dejás vacío, se usa la transmisión de «En vivo»", inputmode: "url" });
    const cascada = (desde) => {
      if (desde <= 0) opciones(cat, opcCategorias(camp.value), { vacio: "— Todas —", valor: desde < 0 && p0 ? p0.categoria_id : "" });
      if (desde <= 1) opciones(jor, opcJornadas(camp.value, cat.value || undefined), { vacio: "— Todas —", valor: desde < 0 && p0 ? p0.jornada_id : "" });
      opciones(par, camp.value ? opcPartidos(camp.value, cat.value, jor.value) : [], { vacio: camp.value ? "— Sin partido (solo título) —" : "— Primero el campeonato —", valor: desde < 0 && p0 ? p0.id : "" });
      ponerNombres();
    };
    const ponerNombres = () => {
      const p = partidoPorId(par.value);
      local.placeholder = p ? p.equipo_local : "Equipo local";
      visit.placeholder = p ? p.equipo_visitante : "Equipo visitante";
    };
    camp.addEventListener("change", () => cascada(0));
    cat.addEventListener("change", () => cascada(1));
    jor.addEventListener("change", () => cascada(2));
    par.addEventListener("change", ponerNombres);
    cascada(-1);
    const guardar = h("button", { class: "btn btn--primary", type: "submit" }, "Guardar partido");
    const form = h("form", { class: "form" },
      h("div", { class: "rd-rejilla" }, campo("Campeonato", camp), campo("Categoría", cat), campo("Jornada", jor)),
      campo("Partido", par, "Los equipos y los escudos salen del partido. Si no está cargado, dejalo vacío y escribí los nombres."),
      opcional("Cambiar nombres, título o video",
        h("div", { class: "rd-rejilla" }, campo("Local (nombre corto)", local), campo("Visitante (nombre corto)", visit)),
        campo("Título", titulo, "Solo si no hay partido, o para algo especial."),
        campo("Enlace del video en vivo", video, "Opcional. El botón «Ver con video» aparece solo mientras la transmisión de YouTube está EN VIVO (sección En vivo); si lo dejás vacío se usa ese enlace.")),
      h("div", { class: "barra-acciones" }, guardar));
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      conBoton(guardar, async () => {
        const cambios = {
          partido_id: par.value || null, local: local.value.trim() || null, visitante: visit.value.trim() || null,
          titulo: titulo.value.trim() || null, video_url: video.value.trim() || null
        };
        if (cambios.video_url && !/^https:\/\//.test(cambios.video_url)) throw new Error("El enlace del video debe empezar con https://");
        if (cambios.partido_id !== r.partido_id) Object.assign(cambios, { marcador_local: null, marcador_visitante: null, reloj_segundos: 0, reloj_desde: null, periodo: null });
        r = await cambiarRadio(cambios);
        aviso("Partido guardado.");
        pintarMarcador(); pintarEscudos();
      }, "Guardando…");
    });
    vaciar(zonaPartido, h("h2", { text: "Partido que se transmite" }), form, zonaEscudos);
    pintarEscudos();
  }

  /* Escudos del partido elegido (se reutilizan en todos los partidos del equipo) */
  const zonaEscudos = h("div", { class: "rd-escudos" });
  function pintarEscudos() {
    const n = nombres();
    if (!n.local || !n.visitante) { vaciar(zonaEscudos); return; }
    const tarjeta = (equipo) => {
      const e = escudoDe(equipo, n.campeonato);
      const entrada = h("input", { type: "file", accept: "image/png,image/webp,image/jpeg", class: "oculto" });
      const btn = boton(e ? "Cambiar escudo" : "Subir escudo", () => entrada.click(), "btn--sec btn--mini");
      entrada.addEventListener("change", () => conBoton(btn, async () => {
        const archivo = entrada.files[0]; if (!archivo) return;
        const ruta = await subirImagen("escudos", archivo);
        // Un escudo general (sirve para todos los campeonatos), salvo que el equipo ya tenga uno propio de este campeonato
        const propio = e && e.campeonato_id ? e : null;
        const fila = propio || escudos.find((x) => clave(x.equipo) === clave(equipo) && !x.campeonato_id);
        const res = fila
          ? await app.sb.from("escudos").update({ imagen: ruta }).eq("id", fila.id)
          : await app.sb.from("escudos").insert({ equipo: equipo.trim(), imagen: ruta, campeonato_id: null });
        if (res.error) { await borrarImagen(ruta); throw res.error; }
        if (fila) borrarImagen(fila.imagen);
        await cargarEscudos(); pintarEscudos();
        aviso("Escudo guardado. Se va a usar en todos los partidos de " + equipo + ".");
      }, "Subiendo…"));
      return h("div", { class: "rd-escudo" },
        e ? h("img", { src: imagen(e.imagen), alt: "", width: 56, height: 56 }) : h("span", { class: "rd-escudo__vacio", "aria-hidden": "true" }, equipo.slice(0, 2).toUpperCase()),
        h("strong", {}, equipo), btn, entrada);
    };
    vaciar(zonaEscudos, h("h3", { text: "Escudos" }), h("div", { class: "rd-escudos__fila" }, tarjeta(n.local), tarjeta(n.visitante)));
  }

  /* ---------- 3. Marcador y tiempo ---------- */
  function pintarMarcador() {
    const n = nombres();
    const seg = () => r.reloj_segundos + (r.reloj_desde ? Math.max(0, Math.floor((Date.now() - new Date(r.reloj_desde)) / 1000)) : 0);
    const visor = h("output", { class: "rd-reloj" }, reloj(seg()));
    const goles = (lado) => (lado === "l" ? r.marcador_local : r.marcador_visitante);
    const cambiarGol = (lado, d) => async (ev) => conBoton(ev.currentTarget, async () => {
      const l = Math.max(0, Math.min(99, (r.marcador_local ?? 0) + (lado === "l" ? d : 0)));
      const v = Math.max(0, Math.min(99, (r.marcador_visitante ?? 0) + (lado === "v" ? d : 0)));
      r = await cambiarRadio({ marcador_local: l, marcador_visitante: v });
      pintarMarcador();
    });
    const equipo = (lado, nombre) => h("div", { class: "rd-gol" },
      h("span", { class: "rd-gol__nombre" }, nombre || (lado === "l" ? "Local" : "Visitante")),
      h("div", { class: "rd-gol__mando" },
        boton("−", cambiarGol(lado, -1), "btn--sec", { "aria-label": "Restar un gol a " + (nombre || "este equipo") }),
        h("strong", { class: "rd-gol__num" }, goles(lado) == null ? "–" : String(goles(lado))),
        boton("+", cambiarGol(lado, 1), "btn--primary", { "aria-label": "Sumar un gol a " + (nombre || "este equipo") })));
    const periodo = opciones(h("select"), ["1T", "Entretiempo", "2T", "Alargue", "Penales", "Final"].map((x) => ({ valor: x, texto: x })), { vacio: "— Sin indicar —", valor: r.periodo || "" });
    periodo.addEventListener("change", () => cambiarRadio({ periodo: periodo.value || null }).then((x) => { r = x; aviso("Período: " + (r.periodo || "sin indicar")); }).catch((e) => aviso(errorAmigable(e), "error")));
    const corriendo = Boolean(r.reloj_desde);
    const mandoReloj = boton(corriendo ? "Pausar reloj" : "Iniciar reloj", (ev) => conBoton(ev.currentTarget, async () => {
      r = await cambiarRadio(corriendo ? { reloj_segundos: Math.min(36000, seg()), reloj_desde: null } : { reloj_desde: new Date().toISOString(), reloj_visible: true });
      pintarMarcador();
    }), corriendo ? "btn--sec" : "btn--primary");
    const ajustar = boton("Poner en…", async () => {
      const entrada = h("input", { type: "text", inputmode: "numeric", pattern: "\\d{1,3}:\\d{2}", value: reloj(seg()), "aria-label": "Minutos y segundos" });
      const ok = h("button", { class: "btn btn--primary", type: "submit" }, "Guardar");
      const f = h("form", { class: "form" }, campo("Minutos:segundos", entrada, "Ej.: 20:00 para empezar el segundo tiempo."), h("div", { class: "barra-acciones" }, ok));
      const d = dialogo("Ajustar el reloj", f);
      f.addEventListener("submit", (ev) => { ev.preventDefault(); conBoton(ok, async () => {
        const m = /^(\d{1,3}):([0-5]\d)$/.exec(entrada.value.trim()); if (!m) throw new Error("Escribilo como 20:00");
        r = await cambiarRadio({ reloj_segundos: Math.min(36000, +m[1] * 60 + +m[2]), reloj_desde: r.reloj_desde ? new Date().toISOString() : null, reloj_visible: true });
        d.close(); pintarMarcador();
      }); });
    }, "btn--sec");
    const visible = h("input", { type: "checkbox", checked: r.reloj_visible });
    visible.addEventListener("change", () => cambiarRadio({ reloj_visible: visible.checked }).then((x) => { r = x; }).catch((e) => aviso(errorAmigable(e), "error")));
    const limpiar = boton("Borrar marcador", (ev) => conBoton(ev.currentTarget, async () => {
      r = await cambiarRadio({ marcador_local: null, marcador_visitante: null, reloj_segundos: 0, reloj_desde: null, reloj_visible: false, periodo: null });
      pintarMarcador();
    }), "btn--sec btn--mini");
    vaciar(zonaMarcador, h("h2", { text: "Marcador y tiempo" }),
      h("p", { class: "nota" }, "Se ve en el reproductor y en la pantalla de bloqueo del celular. Broadcast Studio podrá actualizarlo solo en el futuro."),
      h("div", { class: "rd-marcador" }, equipo("l", n.local), equipo("v", n.visitante)),
      h("div", { class: "rd-tiempo" }, visor, mandoReloj, ajustar, campo("Período", periodo),
        h("label", { class: "campo campo--check" }, visible, h("span", { text: "Mostrar el reloj en la web" }))),
      h("p", {}, limpiar));
    clearInterval(temporizador);
    temporizador = setInterval(() => {
      if (!visor.isConnected) { clearInterval(temporizador); return; }
      visor.textContent = reloj(seg());
      if (Date.now() % 10000 < 1000) pintarEstado();
    }, 1000);
  }

  /* ---------- Patrocinadores ---------- */
  async function pintarPatro() {
    const { data, error } = await app.sb.from("radio_patrocinadores").select("*").order("orden").order("nombre");
    if (error) { vaciar(zonaPatro, h("p", { class: "error" }, errorAmigable(error))); return; }
    const hoy = new Date().toISOString().slice(0, 10);
    const vigente = (p) => p.activo && (!p.desde || p.desde <= hoy) && (!p.hasta || p.hasta >= hoy);
    vaciar(zonaPatro,
      h("p", { class: "nota" }, "Sus logos se ven, discretos, en el reproductor. Si uno es «exclusivo», se muestra solo ese («Presentado por»). La radio nunca interrumpe el relato con publicidad."),
      data.length ? h("ul", { class: "rd-patro" }, data.map((p) => h("li", {},
        p.logo ? h("img", { src: imagen(p.logo), alt: "", height: 36 }) : null,
        h("div", {}, h("strong", {}, p.nombre),
          h("small", {}, [vigente(p) ? "Se ve ahora" : "No se ve", p.exclusivo ? "Exclusivo" : null, p.hasta ? "hasta " + fechaCorta(p.hasta) : null].filter(Boolean).join(" · "))),
        boton("Editar", () => editarPatro(p), "btn--sec btn--mini")))) : h("p", { class: "nota" }, "Todavía no hay patrocinadores de la radio."),
      boton("Agregar patrocinador", () => editarPatro(null), "btn--sec"),
      h("p", { class: "nota" }, "Anuncios con sonido: preparados pero desactivados. No se reproducen."));
  }
  function editarPatro(p) {
    const nombre = h("input", { type: "text", required: true, maxlength: 80, value: p ? p.nombre : "" });
    const enlace = h("input", { type: "url", maxlength: 300, value: p && p.enlace ? p.enlace : "", placeholder: "https://…", inputmode: "url" });
    const logo = h("input", { type: "file", accept: "image/png,image/webp,image/jpeg" });
    const activo = h("input", { type: "checkbox", checked: p ? p.activo : true });
    const exclusivo = h("input", { type: "checkbox", checked: p ? p.exclusivo : false });
    const desde = h("input", { type: "date", value: p && p.desde ? p.desde : "" });
    const hasta = h("input", { type: "date", value: p && p.hasta ? p.hasta : "" });
    const orden = h("input", { type: "number", min: 0, max: 999, value: p ? p.orden : 0 });
    const guardar = h("button", { class: "btn btn--primary", type: "submit" }, "Guardar");
    const borrar = p ? boton("Eliminar", async () => {
      if (!(await confirmar("¿Eliminar a «" + p.nombre + "» de la radio?", { aceptar: "Eliminar", peligro: true }))) return;
      const { error } = await app.sb.from("radio_patrocinadores").delete().eq("id", p.id);
      if (error) { aviso(errorAmigable(error), "error"); return; }
      borrarImagen(p.logo); d.close(); pintarPatro(); aviso("Patrocinador eliminado.");
    }, "btn--peligro btn--mini") : null;
    const form = h("form", { class: "form" },
      campo("Nombre *", nombre), campo("Logo (PNG con fondo transparente, si se puede)", logo), campo("Enlace a su página", enlace),
      h("label", { class: "campo campo--check" }, activo, h("span", { text: "Se muestra" })),
      h("label", { class: "campo campo--check" }, exclusivo, h("span", { text: "Exclusivo: «Presentado por», sin los demás" })),
      h("div", { class: "rd-rejilla" }, campo("Desde", desde), campo("Hasta", hasta), campo("Orden", orden)),
      h("div", { class: "barra-acciones" }, guardar), borrar);
    const d = dialogo(p ? "Editar patrocinador" : "Nuevo patrocinador", form);
    form.addEventListener("submit", (ev) => { ev.preventDefault(); conBoton(guardar, async () => {
      if (enlace.value && !/^https:\/\//.test(enlace.value.trim())) throw new Error("El enlace debe empezar con https://");
      const datos = { nombre: nombre.value.trim(), enlace: enlace.value.trim() || null, activo: activo.checked, exclusivo: exclusivo.checked,
        desde: desde.value || null, hasta: hasta.value || null, orden: Number(orden.value) || 0 };
      let nuevoLogo = null;
      if (logo.files[0]) { nuevoLogo = await subirImagen("patrocinadores", logo.files[0]); datos.logo = nuevoLogo; }
      const res = p ? await app.sb.from("radio_patrocinadores").update(datos).eq("id", p.id)
        : await app.sb.from("radio_patrocinadores").insert(datos);
      if (res.error) { await borrarImagen(nuevoLogo); throw res.error; }
      if (nuevoLogo && p) borrarImagen(p.logo);
      d.close(); pintarPatro(); aviso("Patrocinador guardado.");
    }, "Guardando…"); });
  }

  /* ---------- Estadísticas ---------- */
  async function pintarEstad() {
    const { data, error } = await app.sb.rpc("radio_estadisticas", { p_dias: 90 });
    if (error) { vaciar(zonaEstad, h("p", { class: "error" }, errorAmigable(error))); return; }
    const total = data.reduce((a, s) => a + Number(s.minutos_escuchados || 0), 0);
    const pico = data.reduce((a, s) => Math.max(a, s.pico), 0);
    vaciar(zonaEstad,
      h("p", { class: "nota" }, "Se mide una vez por minuto mientras hay emisión (últimos 90 días). Sirve para presentar a los patrocinadores."),
      h("dl", { class: "rd-cifras" },
        h("div", {}, h("dt", {}, "Transmisiones"), h("dd", {}, String(data.length))),
        h("div", {}, h("dt", {}, "Pico de oyentes"), h("dd", {}, String(pico))),
        h("div", {}, h("dt", {}, "Horas escuchadas"), h("dd", {}, (total / 60).toFixed(1)))),
      data.length ? h("div", { class: "tabla-envoltura" }, h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, ["Fecha", "Transmisión", "Duración", "Pico", "Promedio"].map((t) => h("th", {}, t)))),
        h("tbody", {}, data.map((s) => h("tr", {},
          h("td", { "data-titulo": "Fecha" }, fechaHora(s.inicio)), h("td", { "data-titulo": "Transmisión" }, s.titulo || "—"),
          h("td", { "data-titulo": "Duración" }, s.minutos + " min" + (s.fin ? "" : " (en curso)")),
          h("td", { "data-titulo": "Pico" }, String(s.pico)), h("td", { "data-titulo": "Promedio" }, String(s.promedio)))))))
        : h("p", { class: "nota" }, "Todavía no hubo transmisiones de radio."));
  }

  /* ---------- Servidor de audio ---------- */
  function pintarTecnica() {
    const audio = h("input", { type: "url", maxlength: 300, value: r.audio_url || "", placeholder: "https://radio.ejemplo.com/vivo", inputmode: "url" });
    const estado = h("input", { type: "url", maxlength: 300, value: r.estado_url || "", placeholder: "https://radio.ejemplo.com/status-json.xsl", inputmode: "url" });
    const montaje = h("input", { type: "text", maxlength: 61, value: r.montaje, pattern: "/[A-Za-z0-9._\\-]{1,60}" });
    const calidad = opciones(h("select"), [64, 96, 128].map((k) => ({ valor: String(k), texto: k + " kbps · ≈" + Math.round(k * 0.45) + " MB por hora" + (k === 96 ? " (recomendada)" : "") })), { vacio: null, valor: String(r.calidad_kbps) });
    const fuente = opciones(h("select"), [{ valor: "vmix", texto: "vMix (el mismo audio de la transmisión)" }, { valor: "otra", texto: "Otra (BUTT, consola, etc.)" }], { vacio: null, valor: r.fuente });
    const detalle = h("input", { type: "text", maxlength: 160, value: r.fuente_detalle || "", placeholder: "Ej.: salida Bus B → VB-Cable" });
    const retraso = h("input", { type: "number", min: 0, max: 60, step: 1, value: r.retraso_marcador ?? 10, inputmode: "numeric" });
    const guardar = h("button", { class: "btn btn--primary", type: "submit" }, "Guardar");
    const form = h("form", { class: "form" },
      h("p", { class: "nota" }, "Estos datos los da el servidor de audio (Icecast). Ver docs/RADIO_INSTALACION.md. Nunca pegues acá la contraseña de emisión: esa va solo en la computadora de vMix."),
      campo("Dirección del audio (la que escucha la gente)", audio, "Servidor propio (Icecast): la dirección del montaje, p. ej. https://radio.lareddeportivatv.com/vivo. Con Caster.fm gratuito: https://www.caster.fm/reproductor/TOKEN-PÚBLICO/CANAL (se usa su reproductor oficial; ver docs/RADIO_CASTER_FM.md)."), campo("Dirección del estado del servidor", estado, "La página status-json.xsl de Icecast (con Caster.fm: https://SERVIDOR:PUERTO/status-json.xsl). Con ella la web sabe si hay sonido y cuántos escuchan."),
      h("div", { class: "rd-rejilla" }, campo("Punto de montaje", montaje), campo("Calidad", calidad, "Tiene que coincidir con la que emite vMix/FFmpeg.")),
      h("div", { class: "rd-rejilla" }, campo("Fuente", fuente), campo("Detalle de la fuente", detalle)),
      campo("Atraso del marcador (segundos)", retraso, "El audio llega a los oyentes unos segundos tarde. Un gol cargado ahora se muestra en la web recién pasado este tiempo, para que nadie lo vea antes de escucharlo. Recomendado: 10 (medido con Icecast: el audio llega hasta ~8 s tarde)."),
      h("label", { class: "campo campo--check" }, h("input", { type: "checkbox", disabled: true, checked: false }), h("span", { text: "Anuncios con sonido (todavía no disponible)" })),
      h("div", { class: "barra-acciones" }, guardar));
    form.addEventListener("submit", (ev) => { ev.preventDefault(); conBoton(guardar, async () => {
      for (const u of [audio.value.trim(), estado.value.trim()]) {
        if (!u || /^https:\/\//.test(u)) continue;
        // http solo para pruebas en esta PC o en la red de la casa; la web publicada exige https
        if (!/^http:\/\/(localhost|127\.0\.0\.1|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(u) || location.protocol === "https:") throw new Error("Las direcciones deben empezar con https://");
      }
      r = await cambiarRadio({ audio_url: audio.value.trim() || null, estado_url: estado.value.trim() || null, montaje: montaje.value.trim() || "/vivo",
        calidad_kbps: Number(calidad.value), fuente: fuente.value, fuente_detalle: detalle.value.trim() || null,
        retraso_marcador: Math.max(0, Math.min(60, Math.round(Number(retraso.value) || 0))) });
      aviso("Servidor de audio guardado."); pintarEstado();
    }, "Guardando…"); });
    vaciar(zonaTecnica, form);
  }

  /* ---------- Claves de Broadcast Studio ---------- */
  async function pintarClaves() {
    const { data, error } = await app.sb.rpc("radio_claves");
    if (error) { vaciar(zonaClaves, h("p", { class: "error" }, errorAmigable(error))); return; }
    const vigentes = data.filter((c) => !c.revocada_en);
    vaciar(zonaClaves,
      h("p", { class: "nota" }, "Para que, más adelante, RDTV Broadcast Studio actualice el partido, el marcador y el reloj solo. La clave se muestra una sola vez; guardala en Broadcast Studio. Ver docs/RADIO_API_BROADCAST_STUDIO.md."),
      vigentes.length ? h("ul", { class: "rd-claves" }, vigentes.map((c) => h("li", {},
        h("div", {}, h("strong", {}, c.nombre), h("small", {}, c.prefijo + "… · creada " + fechaCorta(c.creada_en) + (c.ultimo_uso ? " · usada " + fechaHora(c.ultimo_uso) : " · sin usar"))),
        boton("Revocar", async (ev) => {
          const btn = ev.currentTarget;   // después de la confirmación ya no existe currentTarget
          if (!(await confirmar("La clave «" + c.nombre + "» deja de funcionar enseguida. ¿Revocar?", { aceptar: "Revocar", peligro: true }))) return;
          conBoton(btn, async () => {
            const { error: e } = await app.sb.rpc("radio_revocar_clave", { p_id: c.id }); if (e) throw e;
            aviso("Clave revocada."); pintarClaves();
          });
        }, "btn--sec btn--mini")))) : h("p", { class: "nota" }, "No hay claves vigentes."),
      boton("Crear clave", async () => {
        const nombre = h("input", { type: "text", required: true, maxlength: 60, value: "Broadcast Studio" });
        const ok = h("button", { class: "btn btn--primary", type: "submit" }, "Crear");
        const f = h("form", { class: "form" }, campo("Nombre (para reconocerla)", nombre), h("div", { class: "barra-acciones" }, ok));
        const d = dialogo("Nueva clave", f);
        f.addEventListener("submit", (ev) => { ev.preventDefault(); conBoton(ok, async () => {
          const { data: valor, error: e } = await app.sb.rpc("radio_crear_clave", { p_nombre: nombre.value.trim() });
          if (e) throw e;
          const caja = h("input", { type: "text", readonly: true, value: valor, class: "rd-clave", "aria-label": "Clave nueva" });
          vaciar(f, h("p", {}, "Copiala ahora: no se vuelve a mostrar."), caja,
            h("div", { class: "barra-acciones" }, boton("Copiar", async () => { try { await navigator.clipboard.writeText(valor); aviso("Copiada."); } catch (_) { caja.select(); } }, "btn--primary"),
              boton("Listo", () => d.close(), "btn--sec")));
          caja.select();
          pintarClaves();
        }, "Creando…"); });
      }, "btn--sec"));
  }

  await cargarEscudos();
  pintarEstado(); pintarPartido(); pintarMarcador();
  // Lo plegado se carga al abrirlo
  const alAbrir = (zona, fn) => { const det = zona.closest("details"); let hecho = false; det.addEventListener("toggle", () => { if (det.open && !hecho) { hecho = true; fn(); } }); };
  alAbrir(zonaPatro, pintarPatro); alAbrir(zonaEstad, pintarEstad); alAbrir(zonaTecnica, pintarTecnica); alAbrir(zonaClaves, pintarClaves);
}
