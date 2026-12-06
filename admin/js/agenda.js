/* =========================================================
   Panel RedDeportivaTV · Mi agenda
   Flujo corto: tocar el día → escribir qué es → Guardar.
   Todo lo demás (horario, servicio, lugar, notas, qué se ve en la web)
   es opcional y tiene valores por defecto prudentes:
     · se ve en la web solo como «Reservado» (nunca el nombre si no se pide);
     · confirmada; servicio: fotografía; horario a confirmar.
   Protecciones:
     · cada actividad nueva lleva su id desde que se abre el formulario:
       un doble toque o un reintento no la duplica;
     · al editar se comprueba que nadie la haya cambiado mientras tanto
       (actualizado_en), igual que en las noticias;
     · las superposiciones de horario se avisan pero no se bloquean.
   La base valida todo de nuevo (M7): esto solo ayuda a cargar bien.
   ========================================================= */
import { app, recargarCatalogos } from "./estado.js";
import { h, vaciar, aviso, campo, boton, conBoton, encabezado, dialogo, confirmar, errorAmigable, opcional, zonaPeligro } from "./ui.js";
import {
  SERVICIOS, hoyParaguay, mesDe, sumarMeses, sumarDias, rangoGrilla, diaSemana, fechaLarga, nombreMes,
  fechaValida, horario, estadoDia
} from "/js/agenda-vista.js";

const VISIBILIDAD = {
  publica: { texto: "Nombre y horario", ayuda: "Se ve el nombre, el servicio y el horario." },
  reserva: { texto: "Solo «Reservado»", ayuda: "Se ve que hay una reserva y su horario, sin el nombre." },
  privada: { texto: "Nada (privado)", ayuda: "Solo cuenta como horario ocupado. No se ve nombre, motivo ni lugar." }
};
const DIAS_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const COLUMNAS = "id,titulo,fecha,todo_el_dia,hora_inicio,hora_fin,servicio,campeonato_id,lugar,lugar_publico,notas,estado,visibilidad,actualizado_en";

const hh = (t) => (t ? String(t).slice(0, 5) : "");
const minutos = (t) => { const [a, b] = String(t).split(":").map(Number); return a * 60 + b; };

/* Para el estado de los días se usan las mismas reglas que la web
   (pero acá se ven también las privadas). */
const OCUPA_TODO = ["cobertura", "no_disponible"];
const comoPublica = (a) => ({ ...a, tipo: a.servicio === "no_disponible" ? "no_disponible" : a.visibilidad, ocupa_todo: OCUPA_TODO.includes(a.servicio), hora_inicio: hh(a.hora_inicio), hora_fin: hh(a.hora_fin) });
/* ¿Chocan dos actividades? Fotografía, transmisión, resumen y narración los
   pueden hacer personas distintas a la vez: solo chocan si son del mismo
   servicio, si alguna ocupa a todo el equipo o si alguna es «Otro». */
const chocan = (x, y) => x === y || OCUPA_TODO.includes(x) || OCUPA_TODO.includes(y) || x === "otro" || y === "otro";

export async function vista(main, params = []) {
  if (!app.cat.campeonatos.length) await recargarCatalogos().catch(() => {});
  const hoy = hoyParaguay();
  let sel = fechaValida(params[0]) ? params[0] : hoy;
  let mes = mesDe(sel);
  let items = [];
  let proximos = [];

  const zonaCal = h("div", { class: "ag-cal" });
  const zonaDia = h("section", { class: "ag-dia", "aria-live": "polite" });
  const zonaProx = h("ul", { class: "ag-prox" });

  vaciar(main,
    encabezado({ titulo: "Mi agenda", guia: "Tocá un día, escribí qué actividad es y tocá Guardar. Lo demás es opcional." }),
    h("div", { class: "ag" }, zonaCal, zonaDia),
    h("section", { class: "bloque" }, h("h2", { text: "Próximas actividades" }), zonaProx));

  async function cargarMes() {
    const { desde, hasta } = rangoGrilla(mes);
    const { data, error } = await app.sb.from("agenda").select(COLUMNAS)
      .gte("fecha", desde).lte("fecha", hasta)
      .order("fecha").order("todo_el_dia", { ascending: false }).order("hora_inicio", { nullsFirst: false });
    if (error) throw error;
    items = data;
  }
  async function cargarProximos() {
    const { data, error } = await app.sb.from("agenda").select(COLUMNAS)
      .gte("fecha", hoy).lte("fecha", sumarDias(hoy, 45)).neq("estado", "cancelada")
      .order("fecha").order("hora_inicio", { nullsFirst: false }).limit(12);
    if (error) throw error;
    proximos = data;
  }
  async function recargar() {
    await Promise.all([cargarMes(), cargarProximos()]);
    dibujar();
  }

  function dibujar() {
    dibujarCalendario();
    dibujarDia();
    dibujarProximos();
  }

  function irA(fecha) {
    sel = fecha;
    history.replaceState(null, "", "#/agenda/" + fecha);
    if (mesDe(fecha) !== mes) { mes = mesDe(fecha); cargarMes().then(dibujar).catch((e) => aviso(errorAmigable(e), "error")); }
    else dibujar();
  }

  /* ---------- Calendario ---------- */
  function dibujarCalendario() {
    const { desde, hasta } = rangoGrilla(mes);
    const { mes: nombre, anio } = nombreMes(mes);
    const filas = [];
    for (let f = desde; f <= hasta;) {
      const celdas = [];
      for (let i = 0; i < 7; i++, f = sumarDias(f, 1)) {
        const fecha = f;
        const del = items.filter((a) => a.fecha === fecha && a.estado !== "cancelada");
        const estado = estadoDia(del.map(comoPublica), fecha, hoy);
        const privadas = del.some((a) => a.visibilidad === "privada");
        const clases = ["ag-d", "ag-d--" + estado];
        if (mesDe(fecha) !== mes) clases.push("ag-d--fuera");
        if (fecha === hoy) clases.push("ag-d--hoy");
        if (fecha === sel) clases.push("ag-d--sel");
        const texto = fechaLarga(fecha, { conAnio: false, conDia: true }) + (fecha === hoy ? ", hoy" : "") +
          (del.length ? ", " + del.length + (del.length === 1 ? " actividad" : " actividades") : ", sin actividades");
        celdas.push(h("td", {}, h("button", {
          type: "button", class: clases.join(" "), "aria-label": texto, "aria-pressed": fecha === sel ? "true" : "false",
          onclick: () => irA(fecha)
        },
          h("span", { class: "ag-d__n" }, String(Number(fecha.slice(8)))),
          del.length ? h("span", { class: "ag-d__cuenta", "aria-hidden": "true" }, estado === "no_disponible" ? "✕" : String(del.length)) : null,
          privadas ? h("span", { class: "ag-d__candado", "aria-hidden": "true", title: "Tiene algo privado" }) : null)));
      }
      filas.push(h("tr", {}, celdas));
    }
    vaciar(zonaCal,
      h("div", { class: "ag-cal__cab" },
        h("h2", { class: "ag-cal__titulo" }, nombre[0].toUpperCase() + nombre.slice(1) + " " + anio),
        h("div", { class: "ag-cal__nav" },
          boton("‹", () => irA(sumarMeses(mes, -1) + "-01"), "btn--sec ag-nav", { "aria-label": "Mes anterior" }),
          boton("Hoy", () => irA(hoy), "btn--sec ag-nav"),
          boton("›", () => irA(sumarMeses(mes, 1) + "-01"), "btn--sec ag-nav", { "aria-label": "Mes siguiente" }))),
      h("table", { class: "ag-grilla" },
        h("thead", {}, h("tr", {}, DIAS_CORTOS.map((d) => h("th", { scope: "col" }, d)))),
        h("tbody", {}, filas)),
      h("p", { class: "ag-leyenda" }, "El número indica cuántas actividades hay. ✕ = día no disponible. 🔒 = tiene algo privado."));
  }

  /* ---------- Día elegido: lista + carga rápida ---------- */
  function dibujarDia() {
    const del = items.filter((a) => a.fecha === sel);
    const activas = del.filter((a) => a.estado !== "cancelada");
    const titulo = h("input", { type: "text", maxlength: 120, placeholder: "Ej.: Final Liga Senior", autocomplete: "off", enterkeyhint: "done", "aria-label": "Qué actividad es, para el " + fechaLarga(sel, { conAnio: false }) });
    const guardar = h("button", { class: "btn btn--primary", type: "submit" }, "Guardar");
    let idNueva = crypto.randomUUID();
    const rapido = h("form", { class: "ag-rapido" },
      h("div", { class: "campo" }, h("span", { class: "campo__etiqueta", "aria-hidden": "true" }, "Agregar al " + fechaLarga(sel, { conAnio: false })),
        h("div", { class: "ag-rapido__fila" }, titulo, guardar)),
      h("small", { class: "campo__ayuda" }, "Se guarda como confirmada, horario a confirmar y en la web solo dice «Reservado». ",
        h("button", { type: "button", class: "ag-enlace", onclick: () => editor({ fecha: sel, titulo: titulo.value }) }, "Agregar con horario y más detalles")));
    rapido.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const nombre = titulo.value.trim();
      if (!nombre) { aviso("Escribí qué actividad es.", "error"); titulo.focus(); return; }
      await conBoton(guardar, async () => {
        await insertar({ id: idNueva, titulo: nombre, fecha: sel });
        idNueva = crypto.randomUUID();
        aviso("Guardado en la agenda.");
        await recargar();
      }, "Guardando…");
    });

    const lista = del.length ? h("ul", { class: "ag-lista" }, del.map((a) => h("li", { class: "ag-act" + (a.estado === "cancelada" ? " ag-act--cancelada" : "") },
      h("div", { class: "ag-act__hora" }, horario(comoPublica(a))),
      h("div", { class: "ag-act__texto" },
        h("strong", {}, a.titulo),
        h("span", {}, [SERVICIOS[a.servicio], a.lugar].filter(Boolean).join(" · ")),
        h("span", { class: "ag-chips" },
          a.estado === "cancelada" ? h("span", { class: "ag-chip ag-chip--cancelada" }, "Cancelada")
            : h("span", { class: "ag-chip ag-chip--" + a.estado }, a.estado === "confirmada" ? "Confirmada" : "A confirmar"),
          a.servicio === "no_disponible" ? null : h("span", { class: "ag-chip ag-chip--vis-" + a.visibilidad }, "Web: " + VISIBILIDAD[a.visibilidad].texto))),
      boton("Editar", () => editor(a), "btn--sec ag-act__editar", { "aria-label": "Editar " + a.titulo }))))
      : h("p", { class: "nota" }, "No hay nada agendado este día.");

    const bloqueado = activas.some((a) => a.servicio === "no_disponible");
    vaciar(zonaDia,
      h("h2", { class: "ag-dia__titulo" }, fechaLarga(sel, { conDia: true }) + (sel === hoy ? " · hoy" : "")),
      lista,
      sel < hoy ? h("p", { class: "nota" }, "Este día ya pasó.") : rapido,
      sel < hoy || bloqueado ? null : h("div", { class: "ag-dia__mas" },
        boton("Marcar el día como no disponible", async (ev) => {
          await conBoton(ev.currentTarget, async () => {
            await insertar({ id: crypto.randomUUID(), titulo: "No disponible", fecha: sel, todo_el_dia: true, servicio: "no_disponible", visibilidad: "privada" });
            aviso("Día marcado como no disponible.");
            await recargar();
          }, "Guardando…");
        }, "btn--sec")));
  }

  function dibujarProximos() {
    vaciar(zonaProx, proximos.length ? proximos.map((a) => h("li", {},
      h("button", { type: "button", class: "ag-prox__item", onclick: () => { irA(a.fecha); zonaDia.scrollIntoView({ block: "start" }); } },
        h("strong", {}, a.titulo),
        h("span", {}, [fechaLarga(a.fecha, { conAnio: false, conDia: true }), horario(comoPublica(a)), a.estado === "pendiente" ? "A confirmar" : null].filter(Boolean).join(" · ")))))
      : h("li", { class: "nota" }, "No hay actividades en las próximas semanas."));
  }

  /* ---------- Guardar ---------- */
  async function insertar(fila) {
    const { error } = await app.sb.from("agenda").insert(fila);
    // Mismo id ya guardado (doble toque o reintento tras un corte): no es un error.
    if (error && error.code === "23505") return;
    if (error) throw error;
  }

  /* Superposición con otras actividades del mismo día (solo aviso). */
  function superpuestas(datos, id) {
    const otras = items.filter((a) => a.fecha === datos.fecha && a.id !== id && a.estado !== "cancelada" && chocan(a.servicio, datos.servicio));
    if (!otras.length || datos.estado === "cancelada") return [];
    if (datos.todo_el_dia) return otras;
    if (!datos.hora_inicio) return [];
    const i = minutos(datos.hora_inicio), f = datos.hora_fin ? minutos(datos.hora_fin) : i + 120;
    return otras.filter((a) => {
      if (a.todo_el_dia) return true;
      if (!a.hora_inicio) return false;
      const ai = minutos(a.hora_inicio), af = a.hora_fin ? minutos(a.hora_fin) : ai + 120;
      return ai < f && i < af;
    });
  }

  /* ---------- Formulario completo (nuevo o editar) ---------- */
  function editor(reg) {
    const nuevo = !reg.id;
    const id = reg.id || crypto.randomUUID();
    const v = Object.assign({ titulo: "", fecha: sel, todo_el_dia: false, hora_inicio: null, hora_fin: null, servicio: "fotografia",
      campeonato_id: null, lugar: "", lugar_publico: false, notas: "", estado: "confirmada", visibilidad: "reserva" }, reg);

    const titulo = h("input", { type: "text", maxlength: 120, required: true, value: v.titulo || "", autocomplete: "off" });
    const fecha = h("input", { type: "date", required: true, value: v.fecha, min: "2024-01-01", max: "2100-12-31" });
    const todoDia = h("input", { type: "checkbox", checked: !!v.todo_el_dia });
    const desde = h("input", { type: "time", value: hh(v.hora_inicio), step: 300 });
    const hasta = h("input", { type: "time", value: hh(v.hora_fin), step: 300 });
    const horas = h("div", { class: "ag-horas" }, campo("Desde", desde), campo("Hasta (opcional)", hasta));
    const servicio = h("select", {}, Object.entries(SERVICIOS).map(([k, t]) => h("option", { value: k, selected: k === v.servicio }, t)));
    const campeonato = h("select", {}, h("option", { value: "" }, "— Ninguno —"),
      app.cat.campeonatos.map((c) => h("option", { value: c.id, selected: c.id === v.campeonato_id }, c.nombre + (c.temporada ? " " + c.temporada : ""))));
    const lugar = h("input", { type: "text", maxlength: 160, value: v.lugar || "", autocomplete: "off", placeholder: "Ej.: Polideportivo Municipal" });
    const lugarPublico = h("input", { type: "checkbox", checked: !!v.lugar_publico });
    const notas = h("textarea", { maxlength: 2000, rows: 3, placeholder: "Contacto, precio, qué llevar… (nunca se muestra en la web)" }, v.notas || "");
    const radios = (nombre, opciones, valor) => h("div", { class: "ag-radios", role: "radiogroup" },
      opciones.map(([val, texto, ayuda]) => h("label", { class: "ag-radio" },
        h("input", { type: "radio", name: nombre, value: val, checked: val === valor }),
        h("span", {}, h("strong", {}, texto), ayuda ? h("small", {}, ayuda) : null))));
    const nombreGrupo = "ag-" + id.slice(0, 8);
    const estado = radios(nombreGrupo + "-estado", [["confirmada", "Confirmada"], ["pendiente", "A confirmar"]], v.estado === "cancelada" ? "confirmada" : v.estado);
    const visib = radios(nombreGrupo + "-vis", Object.entries(VISIBILIDAD).map(([k, o]) => [k, o.texto, o.ayuda]), v.visibilidad);
    const elegido = (grupo) => grupo.querySelector("input:checked").value;

    const actualizarHoras = () => { horas.hidden = todoDia.checked; };
    todoDia.addEventListener("change", actualizarHoras);
    actualizarHoras();
    // «Fecha no disponible»: por defecto todo el día y privado (sin el motivo)
    servicio.addEventListener("change", () => {
      if (servicio.value === "no_disponible") {
        todoDia.checked = true; actualizarHoras();
        visib.querySelector('input[value="privada"]').checked = true;
      }
    });

    const guardar = h("button", { class: "btn btn--primary", type: "submit" }, "Guardar");
    const cerrar = h("button", { class: "btn btn--sec", type: "button" }, "Cerrar sin guardar");
    const form = h("form", { class: "form ag-form" },
      campo("¿Qué actividad es?", titulo),
      campo("Día", fecha),
      h("label", { class: "ag-check" }, todoDia, h("span", {}, "Todo el día")),
      horas,
      h("small", { class: "campo__ayuda" }, "Sin hora: queda como «horario a confirmar»."),
      campo("Servicio", servicio, "Fotos y video pueden coincidir en el mismo horario. «Cobertura completa» y «Fecha no disponible» ocupan a todo el equipo."),
      h("fieldset", { class: "ag-grupo" }, h("legend", {}, "Estado"), estado),
      h("fieldset", { class: "ag-grupo" }, h("legend", {}, "¿Qué se ve en la web?"), visib),
      opcional("Campeonato, lugar y notas internas",
        campo("Campeonato (opcional)", campeonato),
        campo("Lugar (opcional)", lugar),
        h("label", { class: "ag-check" }, lugarPublico, h("span", {}, "Mostrar el lugar en la web (solo si dice «Nombre y horario»)")),
        campo("Notas internas", notas, "Solo las ven los administradores.")),
      nuevo ? null : zonaPeligro(v.estado === "cancelada" ? "Esta actividad está cancelada: no se ve en la web." : "¿Se suspendió? Cancelala: deja de verse en la web y queda en tu historial.",
        h("div", { class: "ag-peligro" },
          v.estado === "cancelada" ? null : boton("Cancelar actividad", () => cambiarEstado("cancelada"), "btn--peligro"),
          boton("Eliminar para siempre", eliminar, "btn--peligro"))),
      h("div", { class: "acciones" }, cerrar, guardar));
    if (!nuevo && v.estado === "cancelada") form.prepend(h("p", { class: "alerta alerta--suave" }, "Cancelada. Si la guardás, vuelve a la agenda."));

    const dlg = dialogo(nuevo ? "Nueva actividad" : "Editar actividad", form, { ancho: true });
    cerrar.addEventListener("click", () => dlg.close());
    if (!titulo.value) titulo.focus();

    function datos() {
      const d = {
        titulo: titulo.value.trim(), fecha: fecha.value, todo_el_dia: todoDia.checked,
        hora_inicio: todoDia.checked ? null : desde.value || null,
        hora_fin: todoDia.checked || !desde.value ? null : hasta.value || null,
        servicio: servicio.value, campeonato_id: campeonato.value || null,
        lugar: lugar.value.trim() || null, lugar_publico: lugarPublico.checked && !!lugar.value.trim(),
        notas: notas.value.trim() || null, estado: elegido(estado), visibilidad: elegido(visib)
      };
      return d;
    }

    async function actualizar(cambios) {
      const { data, error } = await app.sb.from("agenda").update(cambios).eq("id", v.id).eq("actualizado_en", v.actualizado_en).select("id");
      if (error) throw error;
      if (!data.length) throw new Error("Otra persona cambió esta actividad mientras la editabas. Cerrá y abrila de nuevo para ver lo último.");
    }

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const d = datos();
      if (!d.titulo) { aviso("Escribí qué actividad es.", "error"); titulo.focus(); return; }
      if (!fechaValida(d.fecha)) { aviso("Elegí un día válido.", "error"); fecha.focus(); return; }
      if (hasta.value && !desde.value && !d.todo_el_dia) { aviso("Poné también la hora de inicio.", "error"); desde.focus(); return; }
      if (d.hora_inicio && d.hora_fin && d.hora_fin <= d.hora_inicio) { aviso("La hora de fin tiene que ser después del inicio.", "error"); hasta.focus(); return; }
      if (mesDe(d.fecha) !== mes) await cargarMesDe(d.fecha);
      const choque = superpuestas(d, v.id);
      if (choque.length) {
        const lista = choque.map((a) => "• " + a.titulo + " (" + horario(comoPublica(a)) + ")").join("\n");
        const seguir = await confirmar("Coincide con otra actividad del mismo servicio (o de todo el equipo):\n" + lista + "\n\n¿Guardar igual?", { aceptar: "Guardar igual", titulo: "Horario superpuesto" });
        if (!seguir) return;
      }
      await conBoton(guardar, async () => {
        if (nuevo) await insertar({ id, ...d });
        else await actualizar(d);
        aviso(nuevo ? "Guardado en la agenda." : "Cambios guardados.");
        dlg.close();
        sel = d.fecha; mes = mesDe(d.fecha);
        history.replaceState(null, "", "#/agenda/" + sel);
        await recargar();
      }, "Guardando…");
    });

    async function cambiarEstado(nuevoEstado) {
      const si = await confirmar("«" + v.titulo + "» deja de verse en la web. Podés volver a activarla después.", { aceptar: "Sí, cancelar actividad", peligro: true });
      if (!si) return;
      try {
        await actualizar({ estado: nuevoEstado });
        aviso("Actividad cancelada.");
        dlg.close();
        await recargar();
      } catch (e) { aviso(errorAmigable(e), "error"); }
    }
    async function eliminar() {
      const si = await confirmar("Se borra «" + v.titulo + "» para siempre, con sus notas. No se puede deshacer.", { aceptar: "Eliminar para siempre", peligro: true });
      if (!si) return;
      const { error } = await app.sb.from("agenda").delete().eq("id", v.id);
      if (error) { aviso(errorAmigable(error), "error"); return; }
      aviso("Actividad eliminada.");
      dlg.close();
      await recargar();
    }
  }

  /* Para avisar superposiciones en otro mes, se leen las del día elegido. */
  async function cargarMesDe(fecha) {
    const { data } = await app.sb.from("agenda").select(COLUMNAS).eq("fecha", fecha);
    if (data) items = items.filter((a) => a.fecha !== fecha).concat(data);
  }

  await recargar();
}
