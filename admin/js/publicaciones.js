/* =========================================================
   Panel RedDeportivaTV · noticias y álbumes
   Lista, editor, fotos, portada, publicar/despublicar,
   vista previa y compartir.
   ========================================================= */
import * as F from "../../js/admin/fotos-publicacion.js";
import { app, recargarCatalogos, opcCampeonatos, opcCategorias, opcPartidos, nombreCampeonato, nombreCategoria, partidoPorId, etiquetaPartido } from "./estado.js";
import { h, vaciar, aviso, confirmar, campo, opciones, boton, conBoton, slugify, fechaCorta, etiquetaEstado, errorAmigable,
  encabezado, paso, opcional, zonaPeligro, vacio, barraAcciones, otrasAcciones } from "./ui.js";
import { prepararFoto } from "./imagenes.js";
import { abrirVistaPrevia } from "./vista-previa.js";
import { abrirCompartir } from "./compartir.js";

const NOMBRES = {
  noticias: { plural: "Noticias", singular: "noticia", nueva: "Nueva noticia", art: "la" },
  albumes: { plural: "Álbumes", singular: "álbum", nueva: "Nuevo álbum", art: "el" }
};

export async function vista(main, tipo, params) {
  await recargarCatalogos();
  if (params[0]) return editor(main, tipo, params[0] === "nuevo" ? null : params[0]);
  return lista(main, tipo);
}

/* =================== LISTA =================== */

async function lista(main, tipo) {
  const N = NOMBRES[tipo];
  const columnas = "id,slug,titulo,estado,campeonato_id,categoria_id,partido_id,publicado_en,actualizado_en,portada_path" +
    (tipo === "albumes" ? ",fecha,fotos(count)" : "");
  const { data, error } = await app.sb.from(tipo).select(columnas).order("actualizado_en", { ascending: false });
  if (error) throw error;

  const fEstado = opciones(h("select", { "aria-label": "Estado" }),
    [{ valor: "borrador", texto: "Borradores" }, { valor: "publicada", texto: "Publicadas" }, { valor: "pendiente", texto: "A medias" }],
    { vacio: "Todos los estados" });
  const fCamp = opciones(h("select", { "aria-label": "Campeonato" }), opcCampeonatos(), { vacio: "Todos los campeonatos" });
  const fCat = opciones(h("select", { "aria-label": "Categoría" }),
    app.cat.categorias.map((k) => ({ valor: k.id, texto: nombreCampeonato(k.campeonato_id) + " · " + k.nombre })), { vacio: "Todas las categorías" });
  const buscar = h("input", { type: "search", placeholder: "Buscar por título…", "aria-label": "Buscar" });
  const cuerpo = h("tbody");

  function pintar() {
    const q = buscar.value.trim().toLowerCase();
    const filas = data.filter((r) =>
      (!fEstado.value || (fEstado.value === "pendiente" ? ["publicando", "despublicando"].includes(r.estado) : r.estado === fEstado.value)) &&
      (!fCamp.value || r.campeonato_id === fCamp.value) &&
      (!fCat.value || r.categoria_id === fCat.value) &&
      (!q || r.titulo.toLowerCase().includes(q)));
    vaciar(cuerpo, filas.length
      ? filas.map((r) => h("tr", { class: ["publicando", "despublicando"].includes(r.estado) ? "fila--alerta" : "" },
          h("td", { "data-col": "Título" }, h("a", { href: "#/" + tipo + "/" + r.id, class: "enlace-fuerte" }, r.titulo)),
          h("td", { "data-col": "Estado" }, etiquetaEstado(r.estado)),
          h("td", { "data-col": "Campeonato" }, [nombreCampeonato(r.campeonato_id), nombreCategoria(r.categoria_id)].filter(Boolean).join(" · ")),
          h("td", { "data-col": "Fecha" }, fechaCorta(r.fecha || r.publicado_en || r.actualizado_en)),
          tipo === "albumes" ? h("td", { "data-col": "Fotos" }, String(r.fotos && r.fotos[0] ? r.fotos[0].count : 0)) : null,
          h("td", { class: "tabla__acciones" }, h("a", { class: "btn btn--sec", href: "#/" + tipo + "/" + r.id }, "Editar"))))
      : h("tr", {}, h("td", { colspan: 6, class: "vacio" }, data.length ? "No hay resultados con ese filtro." : "Todavía no hay " + N.plural.toLowerCase() + ". Creá " + N.art + " primer" + (tipo === "noticias" ? "a" : "o") + ".")));
  }
  [fEstado, fCamp, fCat].forEach((s) => s.addEventListener("change", pintar));
  buscar.addEventListener("input", pintar);

  const nueva = h("a", { class: "btn btn--primary", href: "#/" + tipo + "/nuevo" }, "+ " + N.nueva);
  vaciar(main,
    encabezado({ titulo: N.plural, guia: "Escribí una noticia con título, texto y una foto. Tocá una noticia para corregirla o despublicarla.", accion: nueva }),
    data.length ? h("div", { class: "filtros" }, buscar, fEstado, fCamp, fCat) : null,
    data.length ? h("div", { class: "tabla-envoltura" },
      h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, ["Título", "Estado", "Campeonato", "Fecha", tipo === "albumes" ? "Fotos" : null, ""].filter((t) => t !== null).map((t) => h("th", { text: t })))),
        cuerpo))
      : vacio("Todavía no hay " + N.plural.toLowerCase() + ". Tocá «+ " + N.nueva + "» para escribir la primera."));
  pintar();
}

/* =================== EDITOR =================== */

async function cargar(tipo, id) {
  const { data, error } = await app.sb.from(tipo).select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

async function cargarFotos(albumId) {
  const { data, error } = await app.sb.from("fotos").select("*").eq("album_id", albumId).order("orden").order("creado_en");
  if (error) throw error;
  return data;
}

async function editor(main, tipo, id) {
  const N = NOMBRES[tipo];
  const esAlbum = tipo === "albumes";
  let reg = id ? await cargar(tipo, id) : { estado: "borrador" };
  let fotos = esAlbum && id ? await cargarFotos(id) : [];
  let archivoPortada = null; // portada nueva elegida (noticias), se sube al guardar
  let portadaEnProceso = null; // mientras se reduce la foto elegida, «Guardar» espera

  /* ---- Controles ---- */
  const titulo = h("input", { type: "text", required: true, maxlength: 160, placeholder: esAlbum ? "Final Sub 17 · Futsal Paranaense" : "Título de la noticia" });
  const slug = h("input", { type: "text", maxlength: 120, pattern: "[a-z0-9]+(-[a-z0-9]+)*" });
  const descripcion = h("textarea", { rows: 2, maxlength: 300, placeholder: "Una o dos líneas. Es lo que se ve al compartir en Facebook y WhatsApp." });
  const contenido = esAlbum ? null : h("textarea", { rows: 12, maxlength: 50000, placeholder: "Escribí la noticia. Dejá una línea en blanco entre párrafos." });
  const fecha = esAlbum ? h("input", { type: "date" }) : null;
  const campeonato = h("select");
  const categoria = h("select");
  const partido = h("select");
  const portadaAlt = h("input", { type: "text", maxlength: 200, placeholder: "Ej.: Jugadores de San Isidro festejan el gol" });

  titulo.value = reg.titulo || "";
  slug.value = reg.slug || "";
  descripcion.value = reg.descripcion || "";
  if (contenido) contenido.value = reg.contenido || "";
  if (fecha) fecha.value = reg.fecha || "";
  portadaAlt.value = reg.portada_alt || "";
  opciones(campeonato, opcCampeonatos(), { vacio: "— Sin campeonato —", valor: reg.campeonato_id });
  // Las categorías dependen del campeonato elegido (cada campeonato tiene las suyas)
  const pintarCategorias = (valor) => {
    opciones(categoria, opcCategorias(campeonato.value), { vacio: "— Sin categoría —", valor });
    categoria.disabled = !campeonato.value;
  };
  pintarCategorias(reg.categoria_id);
  const pintarPartidos = (valor) => opciones(partido, opcPartidos(campeonato.value, categoria.value), { vacio: "— Sin partido —", valor });
  pintarPartidos(reg.partido_id);
  campeonato.addEventListener("change", () => { pintarCategorias(""); pintarPartidos(""); });
  categoria.addEventListener("change", () => pintarPartidos(partido.value));
  partido.addEventListener("change", () => {
    const p = partidoPorId(partido.value);
    if (!p) return;
    if (campeonato.value !== p.campeonato_id) { campeonato.value = p.campeonato_id; pintarCategorias(p.categoria_id || ""); }
    if (p.categoria_id) categoria.value = p.categoria_id;
    if (fecha && !fecha.value && p.fecha) fecha.value = p.fecha;
  });

  // Dirección (slug): automática mientras sea borrador y no se edite a mano.
  let slugManual = Boolean(reg.slug);
  const slugBloqueado = reg.estado !== "borrador";
  slug.readOnly = slugBloqueado;
  slug.addEventListener("input", () => (slugManual = true));
  titulo.addEventListener("input", () => { if (!slugManual && !slugBloqueado) slug.value = slugify(titulo.value); });

  /* ---- Datos del formulario ---- */
  function datosFormulario() {
    const d = {
      titulo: titulo.value.trim(),
      slug: slug.value.trim() || slugify(titulo.value),
      descripcion: descripcion.value.trim() || null,
      campeonato_id: campeonato.value || null,
      categoria_id: categoria.value || null,
      partido_id: partido.value || null,
      portada_alt: portadaAlt.value.trim() || null
    };
    if (contenido) d.contenido = contenido.value.trim() || null;
    if (fecha) d.fecha = fecha.value || null;
    return d;
  }

  async function guardar() {
    if (!form.reportValidity()) throw new Error("Completá los campos obligatorios.");
    if (portadaEnProceso) await portadaEnProceso;
    const datos = datosFormulario();
    if (!datos.slug) throw new Error("Escribí un título.");
    if (reg.id) {
      let consulta = app.sb.from(tipo).update(datos).eq("id", reg.id);
      // Noticias: si se guardó desde otro aparato mientras se editaba acá (misma cuenta
      // usada por dos personas), no pisar esa versión sin avisar.
      if (!esAlbum && reg.actualizado_en) consulta = consulta.eq("actualizado_en", reg.actualizado_en);
      const { data, error } = await consulta.select("*").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Esta noticia se guardó desde otro aparato mientras la editabas. Tu texto quedó guardado en este aparato: recargá la página y vas a poder elegir cuál queda.");
      reg = data;
    } else {
      const { data, error } = await app.sb.from(tipo).insert(datos).select("*").single();
      if (error) throw error;
      reg = data;
    }
    if (archivoPortada) {
      const anterior = reg.portada_path;
      const nueva = await F.subirPortada(app.sb, tipo, reg.id, archivoPortada);
      const { data, error } = await app.sb.from(tipo).update({ portada_path: nueva }).eq("id", reg.id).select("*").single();
      if (error) { await F.borrarArchivos(app.sb, [nueva]); throw error; }
      reg = data;
      archivoPortada = null;
      if (anterior && anterior !== nueva) await F.borrarArchivos(app.sb, [anterior]).catch(() => {});
    }
    return reg;
  }

  async function recargarEditor() {
    await editor(main, tipo, reg.id);
  }

  /* ---- Acciones ---- */
  const estadoLinea = h("p", { class: "progreso", "aria-live": "polite" });
  const progreso = (texto) => (hechos, total) => { estadoLinea.textContent = total ? texto + " " + hechos + " de " + total + " archivos…" : texto + "…"; };

  async function accionGuardar(ev) {
    await conBoton(ev.target, async () => {
      const nuevo = !reg.id;
      await guardar();
      borrarLocal();
      aviso("Guardado.");
      if (nuevo) location.replace("#/" + tipo + "/" + reg.id);
      else await recargarEditor();
    }, "Guardando…");
  }

  async function accionPublicar(ev) {
    if (!titulo.value.trim()) { aviso("Falta el título (paso 1).", "error"); titulo.focus(); return; }
    if (!esAlbum && !contenido.value.trim()) { aviso("Falta el texto de la noticia (paso 1).", "error"); contenido.focus(); return; }
    if (esAlbum && !fotos.length) { aviso("Subí al menos una foto antes de publicar.", "error"); return; }
    if (!(await confirmar("«" + titulo.value.trim() + "» va a quedar visible en la web.", { titulo: "¿Publicar ahora?", aceptar: "Sí, publicar" }))) return;
    await conBoton(ev.target, async () => {
      const nuevo = !reg.id;
      await guardar();
      borrarLocal();
      await F.publicar(app.sb, tipo, reg.id, { alProgresar: progreso("Publicando: moviendo") });
      aviso("¡Publicad" + (esAlbum ? "o" : "a") + "! Ya se ve en la web.");
      if (nuevo) location.replace("#/" + tipo + "/" + reg.id);
      else await recargarEditor();
    }, "Publicando…");
  }

  async function accionDespublicar(ev) {
    if (!(await confirmar("«" + reg.titulo + "» deja de verse en la web y vuelve a borrador. La foto puede tardar unos minutos en irse.", { titulo: "¿Despublicar?", aceptar: "Sí, despublicar", peligro: true }))) return;
    await conBoton(ev.target, async () => {
      await F.despublicar(app.sb, tipo, reg.id, { alProgresar: progreso("Despublicando: moviendo") });
      aviso("Despublicad" + (esAlbum ? "o" : "a") + ". Volvió a borrador.");
      await recargarEditor();
    }, "Despublicando…");
  }

  async function accionCompletar(ev) {
    await conBoton(ev.target, async () => {
      const estado = await F.completar(app.sb, tipo, reg.id, { alProgresar: progreso("Completando: moviendo") });
      aviso("Listo: quedó " + (estado === "publicada" ? "publicada" : "en borrador") + ".");
      await recargarEditor();
    }, "Completando…");
  }

  async function accionRevertir(ev) {
    await conBoton(ev.target, async () => {
      if (reg.estado === "publicando") await F.despublicar(app.sb, tipo, reg.id, { alProgresar: progreso("Cancelando") });
      else await F.publicar(app.sb, tipo, reg.id, { alProgresar: progreso("Cancelando") });
      aviso("Listo.");
      await recargarEditor();
    }, "Cancelando…");
  }

  async function accionBorrar(ev) {
    if (!(await confirmar("Vas a eliminar «" + reg.titulo + "»" + (esAlbum ? " con todas sus fotos" : "") + ". No se puede deshacer.", { titulo: "¿Eliminar " + N.singular + "?", aceptar: "Sí, eliminar", peligro: true }))) return;
    await conBoton(ev.target, async () => {
      await F.borrarPublicacion(app.sb, tipo, reg.id, { alProgresar: progreso("Eliminando") });
      aviso("Eliminad" + (esAlbum ? "o" : "a") + ".");
      location.hash = "#/" + tipo;
    }, "Eliminando…");
  }

  async function datosVistaPrevia() {
    const d = datosFormulario();
    let portadaUrl = null;
    let fotosVista = [];
    if (archivoPortada) portadaUrl = URL.createObjectURL(archivoPortada);
    const rutas = [reg.portada_path, ...fotos.map((f) => f.path), ...fotos.map((f) => f.mini_path)];
    const urls = await F.urlsParaVer(app.sb, rutas);
    if (!portadaUrl && reg.portada_path) portadaUrl = urls[reg.portada_path];
    fotosVista = fotos.map((f) => ({ src: urls[f.path], mini: urls[f.mini_path] || urls[f.path], alt: f.alt, descripcion: f.descripcion }));
    if (!portadaUrl && fotosVista[0]) portadaUrl = fotosVista[0].src;
    const p = partidoPorId(d.partido_id);
    return {
      tipo, titulo: d.titulo, descripcion: d.descripcion, contenido: d.contenido, slug: d.slug,
      fecha: d.fecha || (p && p.fecha) || reg.publicado_en || new Date().toISOString(),
      campeonato: nombreCampeonato(d.campeonato_id), categoria: nombreCategoria(d.categoria_id),
      partido: p ? etiquetaPartido(Object.assign({}, p, { fecha: null })) : "",
      portada: portadaUrl, portada_alt: d.portada_alt, fotos: fotosVista
    };
  }

  /* ---- Formulario ---- */
  const form = h("form", { class: "form form--ancho", onsubmit: (ev) => ev.preventDefault() });
  // Noticias: el campeonato va a la vista (paso 3, opcional); en álbumes sigue en "Más opciones".
  const masDatos = opcional("Más opciones (no hace falta tocarlas)",
    campo("Resumen corto", descripcion, "Se ve al compartir en Facebook y WhatsApp. Si lo dejás vacío, se usa el comienzo del texto."),
    h("div", { class: "form__fila" },
      fecha ? campo("Fecha", fecha) : null,
      esAlbum ? campo("Campeonato", campeonato) : null,
      campo("Categoría", categoria),
      campo("Partido", partido)),
    campo("Dirección en la web", slug, slugBloqueado
      ? "No se puede cambiar mientras está publicada: rompería los enlaces ya compartidos."
      : "Se completa sola con el título."));
  form.append(
    paso(1, "Título y texto", null,
      campo("Título *", titulo, "Corto y claro, como un titular de diario."),
      contenido ? campo("Texto de la noticia *", contenido, "Dejá una línea en blanco entre párrafos.") : null));

  // Portada de noticias (archivo propio)
  let zonaPortada = null;
  if (!esAlbum) {
    const vistaPortada = h("img", { class: "portada__img", alt: "" });
    const entrada = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });
    if (reg.portada_path) F.urlsParaVer(app.sb, [reg.portada_path]).then((u) => { vistaPortada.src = u[reg.portada_path]; });
    entrada.addEventListener("change", () => {
      const archivo = entrada.files[0];
      if (!archivo) return;
      portadaEnProceso = prepararFoto(archivo)
        .then((preparada) => {
          archivoPortada = preparada.archivo;
          vistaPortada.src = URL.createObjectURL(archivoPortada);
          aviso("Foto lista. Se sube al publicar o guardar.");
          zonaPortada.querySelector(".zona-subida strong").textContent = "Tocá para cambiar la foto";
        })
        .catch((e) => {
          entrada.value = "";
          aviso(errorAmigable(e), "error");
        })
        .finally(() => { portadaEnProceso = null; });
    });
    entrada.className = "oculto";
    entrada.id = "fotoNoticia";
    zonaPortada = paso(2, "Foto principal", "Una sola foto. Se achica sola para que cargue rápido.",
      h("div", { class: "portada-noticia" }, vistaPortada,
        h("label", { class: "zona-subida", for: "fotoNoticia" },
          h("strong", { text: reg.portada_path ? "Tocá para cambiar la foto" : "Tocá para elegir la foto" }),
          h("small", { text: "JPG, PNG o WebP." })),
        entrada,
        opcional("Describir la foto (opcional)", campo("¿Qué se ve en la foto?", portadaAlt, "Ayuda a personas ciegas y a Google."))));
  }

  const zonaCampeonato = esAlbum ? null : paso(3, "¿De qué campeonato es?",
    "Opcional. Si elegís uno, la noticia también aparece en la página de ese campeonato.",
    campo("Campeonato", campeonato));

  /* ---- Texto guardado en este aparato (por si se corta internet o se cierra la página) ---- */
  // Copia local por usuario: otra persona que entre al panel en este aparato no la ve,
  // y «Salir» la borra (ver app.js). Las copias de más de 7 días se descartan.
  const prefijoLocal = "rdtv-texto-" + app.usuario.id + "-" + tipo + "-";
  const claveLocal = prefijoLocal + (reg.id || "nueva");
  const textoLocal = (() => {
    try {
      const t = JSON.parse(localStorage.getItem(claveLocal) || "null");
      return t && Date.now() - t.t < 7 * 86400000 ? t : null;
    } catch (_) { return null; }
  })();
  const guardarLocal = () => {
    if (esAlbum) return;
    try {
      if (!titulo.value.trim() && !contenido.value.trim()) { localStorage.removeItem(claveLocal); return; }
      localStorage.setItem(claveLocal, JSON.stringify({ titulo: titulo.value, contenido: contenido.value, descripcion: descripcion.value, t: Date.now(), base: reg.actualizado_en || null }));
    } catch (_) { /* sin espacio o modo privado: se sigue sin copia local */ }
  };
  const borrarLocal = () => { try { localStorage.removeItem(claveLocal); localStorage.removeItem(prefijoLocal + "nueva"); } catch (_) {} };
  let temporizadorLocal = null;
  if (!esAlbum) [titulo, contenido, descripcion].forEach((c) => c.addEventListener("input", () => {
    clearTimeout(temporizadorLocal);
    temporizadorLocal = setTimeout(guardarLocal, 800);
  }));
  const hayTextoPerdido = !esAlbum && textoLocal &&
    (textoLocal.titulo !== titulo.value || textoLocal.contenido !== contenido.value) &&
    (!reg.actualizado_en || textoLocal.base === reg.actualizado_en || textoLocal.t > Date.parse(reg.actualizado_en));
  // ¿Se guardó una versión más nueva desde otro aparato después de esta copia?
  const cambioEnOtroAparato = hayTextoPerdido && !!reg.actualizado_en && "base" in textoLocal && textoLocal.base !== reg.actualizado_en;
  const avisoRecuperar = hayTextoPerdido
    ? h("div", { class: "alerta alerta--info", role: "status" },
        h("strong", { text: "Hay un texto sin guardar de " + new Date(textoLocal.t).toLocaleString("es-PY", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + "." }),
        " Quedó en este aparato antes de que se cerrara la página o se cortara internet.",
        cambioEnOtroAparato ? h("p", { text: "Ojo: después se guardó otra versión desde otro aparato (la que ves abajo). Si recuperás este texto y guardás, reemplaza esa versión." }) : null,
        h("div", { class: "acciones" },
          boton("Recuperar el texto", (ev) => {
            titulo.value = textoLocal.titulo || "";
            contenido.value = textoLocal.contenido || "";
            descripcion.value = textoLocal.descripcion || "";
            titulo.dispatchEvent(new Event("input"));
            ev.target.closest(".alerta").remove();
            aviso("Texto recuperado. Tocá «Guardar» para no perderlo.");
          }, "btn--primary"),
          boton("Descartar", (ev) => { borrarLocal(); ev.target.closest(".alerta").remove(); }, "btn--sec")))
    : null;

  /* ---- Barra de acciones ---- */
  const pendiente = ["publicando", "despublicando"].includes(reg.estado);
  const esBorrador = reg.estado === "borrador";
  const barra = barraAcciones(
    esBorrador ? boton("Guardar borrador", accionGuardar, "btn--sec") : boton("Guardar cambios", accionGuardar, "btn--primary"),
    esBorrador ? boton("Publicar", accionPublicar, "btn--primary") : null);
  const otras = otrasAcciones(
    boton("Vista previa", async (ev) => conBoton(ev.target, async () => abrirVistaPrevia(await datosVistaPrevia()))),
    reg.estado === "publicada" ? boton("Compartir", () => abrirCompartir(app.sb, tipo, reg)) : null,
    reg.estado === "publicada" ? h("a", { class: "btn btn--sec", href: "/" + tipo + "/" + reg.slug, target: "_blank", rel: "noopener" }, "Ver en la web ↗") : null,
    reg.estado === "publicada" ? boton("Despublicar", accionDespublicar, "btn--sec") : null);

  const alerta = pendiente
    ? h("div", { class: "alerta", role: "alert" },
        h("strong", { text: reg.estado === "publicando" ? "La publicación quedó a medias." : "La despublicación quedó a medias." }),
        " Probablemente se cortó internet. Mientras tanto no se muestra en la web. ",
        boton("Completar ahora", accionCompletar, "btn--primary"),
        boton(reg.estado === "publicando" ? "Cancelar y dejar en borrador" : "Cancelar y dejar publicada", accionRevertir))
    : null;

  vaciar(main,
    encabezado({
      titulo: reg.id ? reg.titulo : N.nueva,
      volver: { href: "#/" + tipo, texto: "Volver a " + N.plural.toLowerCase() },
      estado: reg.id ? etiquetaEstado(reg.estado) : null,
      guia: esBorrador
        ? "Completá los pasos y tocá «Publicar». Si no terminás, «Guardar borrador» la deja guardada sin mostrarla."
        : "Está en la web. Si cambiás algo, tocá «Guardar cambios»."
    }),
    alerta,
    avisoRecuperar,
    barra,
    otras,
    estadoLinea,
    form,
    zonaPortada,
    zonaCampeonato,
    esAlbum ? seccionFotos() : null,
    h("section", { class: "paso" }, masDatos),
    reg.id ? zonaPeligro("¿La cargaste por error? Podés eliminar " + N.art + " " + N.singular + ". No se puede deshacer.", boton("Eliminar " + N.singular, accionBorrar, "btn--peligro")) : null);
  if (!reg.id) titulo.focus();

  /* =================== FOTOS DEL ÁLBUM =================== */
  function seccionFotos() {
    const contenedor = h("section", { class: "bloque" }, h("h2", { text: "Fotos" }));
    if (!reg.id) {
      contenedor.appendChild(h("p", { class: "nota" }, "Guardá el álbum para empezar a subir fotos."));
      return contenedor;
    }
    const entrada = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", multiple: true, class: "oculto", id: "subirFotos" });
    const zona = h("label", { class: "zona-subida", for: "subirFotos" },
      h("strong", { text: "Tocá para elegir fotos" }), " o arrastralas acá",
      h("small", { text: "JPG, PNG o WebP hasta 40 MB. Se reducen a 2048 px y se les quitan los datos de ubicación." }));
    const grilla = h("div", { class: "fotos" });
    const progresoFotos = h("p", { class: "progreso", "aria-live": "polite" });
    contenedor.append(entrada, zona, progresoFotos, grilla);

    async function subir(archivos) {
      const lista = [...archivos];
      if (!lista.length) return;
      let orden = fotos.reduce((m, f) => Math.max(m, f.orden), 0);
      const errores = [];
      zona.classList.add("zona-subida--ocupada");
      for (let i = 0; i < lista.length; i++) {
        progresoFotos.textContent = "Subiendo " + (i + 1) + " de " + lista.length + "…";
        try {
          const foto = await prepararFoto(lista[i]);
          orden += 10;
          const nueva = await F.subirFotoAlbum(app.sb, reg.id, foto, { orden });
          fotos.push(nueva);
          if (!reg.portada_path) {
            const { data } = await app.sb.from("albumes").update({ portada_path: nueva.path }).eq("id", reg.id).select("*").single();
            if (data) reg = data;
          }
        } catch (e) {
          errores.push(lista[i].name + ": " + errorAmigable(e));
        }
      }
      zona.classList.remove("zona-subida--ocupada");
      progresoFotos.textContent = errores.length
        ? "Se subieron " + (lista.length - errores.length) + " de " + lista.length + ". Fallaron: " + errores.join(" · ")
        : "Se subieron " + lista.length + " foto(s).";
      if (errores.length) aviso("Algunas fotos no se subieron. Mirá el detalle debajo del recuadro.", "error");
      entrada.value = "";
      await pintar();
    }

    entrada.addEventListener("change", () => subir(entrada.files));
    zona.addEventListener("dragover", (ev) => { ev.preventDefault(); zona.classList.add("zona-subida--encima"); });
    zona.addEventListener("dragleave", () => zona.classList.remove("zona-subida--encima"));
    zona.addEventListener("drop", (ev) => { ev.preventDefault(); zona.classList.remove("zona-subida--encima"); subir(ev.dataTransfer.files); });

    async function actualizarFoto(foto, cambios) {
      const { data, error } = await app.sb.from("fotos").update(cambios).eq("id", foto.id).select("*").single();
      if (error) throw error;
      Object.assign(foto, data);
    }

    async function mover(indice, delta) {
      const otro = indice + delta;
      if (otro < 0 || otro >= fotos.length) return;
      [fotos[indice], fotos[otro]] = [fotos[otro], fotos[indice]];
      // Renumera y guarda solo las que cambiaron
      const cambios = [];
      fotos.forEach((f, i) => { const nuevo = (i + 1) * 10; if (f.orden !== nuevo) cambios.push([f, nuevo]); });
      await Promise.all(cambios.map(([f, o]) => actualizarFoto(f, { orden: o })));
      await pintar();
    }

    async function hacerPortada(foto) {
      const { data, error } = await app.sb.from("albumes").update({ portada_path: foto.path, portada_alt: foto.alt || null }).eq("id", reg.id).select("*").single();
      if (error) throw error;
      reg = data;
      portadaAlt.value = reg.portada_alt || "";
      aviso("Portada actualizada.");
      await pintar();
    }

    async function quitar(foto) {
      if (!(await confirmar("¿Borrar esta foto del álbum?", { aceptar: "Borrar", peligro: true }))) return;
      if (reg.portada_path === foto.path) {
        const otra = fotos.find((f) => f.id !== foto.id);
        const { data, error } = await app.sb.from("albumes").update({ portada_path: otra ? otra.path : null, portada_alt: otra ? otra.alt : null }).eq("id", reg.id).select("*").single();
        if (error) throw error;
        reg = data;
      }
      await F.borrarFoto(app.sb, foto);
      fotos = fotos.filter((f) => f.id !== foto.id);
      aviso("Foto borrada.");
      await pintar();
    }

    async function pintar() {
      const urls = await F.urlsParaVer(app.sb, fotos.map((f) => f.mini_path || f.path));
      vaciar(grilla, fotos.length ? fotos.map((f, i) => {
        const esPortada = reg.portada_path === f.path;
        const alt = h("input", { type: "text", maxlength: 200, placeholder: "Texto alternativo", "aria-label": "Texto alternativo" });
        const leyenda = h("input", { type: "text", maxlength: 200, placeholder: "Leyenda (opcional)", "aria-label": "Leyenda" });
        alt.value = f.alt || "";
        leyenda.value = f.descripcion || "";
        alt.addEventListener("change", () => actualizarFoto(f, { alt: alt.value.trim() || null })
          .then(async () => {
            if (esPortada) {
              const { data } = await app.sb.from("albumes").update({ portada_alt: f.alt }).eq("id", reg.id).select("*").single();
              if (data) { reg = data; portadaAlt.value = reg.portada_alt || ""; }
            }
          }).catch((e) => aviso(errorAmigable(e), "error")));
        leyenda.addEventListener("change", () => actualizarFoto(f, { descripcion: leyenda.value.trim() || null }).catch((e) => aviso(errorAmigable(e), "error")));
        return h("figure", { class: "foto" + (esPortada ? " foto--portada" : "") },
          h("img", { src: urls[f.mini_path || f.path], alt: f.alt || "", loading: "lazy" }),
          esPortada ? h("span", { class: "foto__sello" }, "Portada") : null,
          h("figcaption", {}, alt, leyenda,
            h("div", { class: "foto__acciones" },
              boton("◀", (ev) => conBoton(ev.target, () => mover(i, -1)), "btn--mini", { "aria-label": "Mover antes", disabled: i === 0 }),
              boton("▶", (ev) => conBoton(ev.target, () => mover(i, 1)), "btn--mini", { "aria-label": "Mover después", disabled: i === fotos.length - 1 }),
              esPortada ? null : boton("Usar de portada", (ev) => conBoton(ev.target, () => hacerPortada(f)), "btn--mini"),
              boton("Borrar", (ev) => conBoton(ev.target, () => quitar(f)), "btn--mini btn--peligro"))));
      }) : h("p", { class: "nota" }, "Todavía no hay fotos."));
    }
    pintar().catch((e) => aviso(errorAmigable(e), "error"));
    return contenedor;
  }
}
