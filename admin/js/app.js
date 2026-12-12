/* =========================================================
   Panel RedDeportivaTV · inicio, sesión y navegación
   - Configuración pública desde /api/config (variables de Cloudflare).
   - Solo entran usuarios registrados en public.administradores.
   - La seguridad real la dan las reglas RLS de la base: aunque alguien
     abra esta página, sin una cuenta de administrador no puede ver
     borradores ni modificar nada.
   ========================================================= */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";
import { app } from "./estado.js";
import { h, vaciar, aviso, campo, boton, conBoton, errorAmigable, seguirAreaVisible, fechaCorta, encabezado } from "./ui.js";
import * as publicaciones from "./publicaciones.js";
import * as catalogos from "./catalogos.js";
import * as transmisiones from "./transmisiones.js";
import * as coberturas from "./coberturas.js";
import * as dias from "./dias.js";
import * as rapida from "./rapida.js";
import * as agenda from "./agenda.js";
import * as radio from "./radio.js";

const $ = (id) => document.getElementById(id);

const SECCIONES = {
  inicio: (main) => vistaInicio(main),
  publicar: (main, p) => rapida.vista(main, p),
  coberturas: (main, p) => coberturas.vista(main, p),
  dias: (main, p) => dias.vista(main, p),
  noticias: (main, p) => publicaciones.vista(main, "noticias", p),
  campeonatos: (main) => catalogos.vista(main, "campeonatos"),
  categorias: (main, p) => catalogos.vista(main, "categorias", p),
  jornadas: (main, p) => catalogos.vista(main, "jornadas", p),
  partidos: (main, p) => catalogos.vista(main, "partidos", p),
  envivo: (main) => transmisiones.vista(main),
  agenda: (main, p) => agenda.vista(main, p),
  radio: (main) => radio.vista(main),
  cuenta: (main) => vistaCuenta(main)
};

/* ---------- Configuración ---------- */

async function configuracion() {
  try {
    const r = await fetch("/api/config", { cache: "no-store" });
    if (r.ok) {
      const c = await r.json();
      if (c.configurado) return c;
    }
  } catch (_) { /* sin funciones (por ejemplo, en un servidor local) */ }
  throw new Error("El panel no está configurado: faltan las variables de Supabase en Cloudflare.");
}

/* ---------- Pantallas ---------- */

/* Textos de noticias guardados en este aparato (copia por si se corta internet).
   Se borran al tocar «Salir»; si la sesión vence sola, se conservan para poder recuperarlos. */
function borrarTextosLocales() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith("rdtv-texto-")).forEach((k) => localStorage.removeItem(k));
  } catch (_) { /* sin acceso al almacenamiento */ }
}

function pantalla(cual) {
  for (const id of ["cargando", "login", "recuperar", "nuevaClave", "panel"]) $(id).hidden = cual !== id;
}

/* ---------- Recuperar la contraseña ----------
   1) «¿Olvidaste tu contraseña?» → correo con un enlace temporal (Supabase).
      El mensaje es siempre el mismo: no revela qué correos tienen cuenta.
   2) El enlace vuelve a /admin/ con #access_token=…&type=recovery: se abre la
      pantalla «Elegí tu contraseña nueva». El enlace sirve también si se pidió
      en la computadora y se abre en el celular. */
function datosDelEnlace() {
  const h = location.hash.startsWith("#") ? location.hash.slice(1) : "";
  if (!/(^|&)(access_token|error_code|error)=/.test(h)) return null;
  const p = new URLSearchParams(h);
  // Sacar los datos del enlace de la barra de direcciones (y del historial)
  history.replaceState(null, "", location.pathname);
  return {
    tipo: p.get("type"), access: p.get("access_token"), refresh: p.get("refresh_token"),
    error: p.get("error_code") || p.get("error"), detalle: p.get("error_description") || ""
  };
}

function mostrarRecuperar() {
  pantalla("recuperar");
  $("recuperarMensaje").textContent = "";
  $("recuperarCorreo").value = $("loginCorreo").value;
  $("recuperarCorreo").focus();
}

async function pedirEnlace(ev) {
  ev.preventDefault();
  const correo = $("recuperarCorreo").value.trim();
  if (!correo) return;
  await conBoton($("recuperarBoton"), async () => {
    const { error } = await app.sb.auth.resetPasswordForEmail(correo, { redirectTo: location.origin + "/admin/" });
    // Siempre el mismo aviso (exista o no la cuenta). Solo se distingue «esperá un rato».
    $("recuperarMensaje").textContent = error && (error.status === 429 || /rate|seconds/i.test(error.message))
      ? "Ya pediste un enlace hace poco. Esperá unos minutos y probá de nuevo."
      : "Listo. Si ese correo tiene una cuenta en el panel, en unos minutos te llega un mensaje con el enlace. Revisá también la carpeta «Spam». El enlace vence en una hora.";
  }, "Enviando…");
}

async function guardarClaveNueva(ev) {
  ev.preventDefault();
  const a = $("nuevaClave1").value, b = $("nuevaClave2").value;
  $("nuevaClaveMensaje").textContent = "";
  if (!$("nuevaClaveForm").reportValidity()) return;
  if (a !== b) { $("nuevaClaveMensaje").textContent = "Las dos contraseñas no coinciden."; return; }
  await conBoton($("nuevaClaveBoton"), async () => {
    const { error } = await app.sb.auth.updateUser({ password: a });
    if (error) {
      $("nuevaClaveMensaje").textContent = /different|same/i.test(error.message)
        ? "Tiene que ser distinta de la anterior."
        : /weak|short|characters/i.test(error.message) ? "Es muy corta o muy fácil. Probá con varias palabras." : errorAmigable(error);
      return;
    }
    $("nuevaClave1").value = $("nuevaClave2").value = "";
    try { sessionStorage.removeItem("rdtv-recuperando"); } catch (_) {}
    const { data: u } = await app.sb.auth.getUser();
    const correo = u && u.user && u.user.email;
    // Cerrar TODAS las sesiones (incluida esta de recuperación): las demás dejan de poder
    // renovarse; un acceso ya emitido sigue valiendo hasta que vence (máximo 1 hora).
    app.cambiandoClave = true;
    await app.sb.auth.signOut({ scope: "global" }).catch(() => {});
    // Entrar de nuevo con la contraseña nueva: solo una sesión con contraseña tiene permisos de admin.
    const r = correo ? await app.sb.auth.signInWithPassword({ email: correo, password: a }) : { error: true };
    app.cambiandoClave = false;
    if (r.error || !r.data.session) { mostrarLogin("Contraseña cambiada. Entrá con la nueva."); return; }
    aviso("Contraseña nueva guardada.");
    await entrar(r.data.session);
  }, "Guardando…");
}

function mostrarError(mensaje) {
  pantalla("cargando");
  vaciar($("cargando"), h("p", { class: "error" }, mensaje));
}

function mostrarLogin(mensaje) {
  pantalla("login");
  $("loginMensaje").textContent = mensaje || "";
  $("loginCorreo").focus();
}

async function verificarAdmin(usuario) {
  const { data, error } = await app.sb.from("administradores").select("nombre").eq("user_id", usuario.id).maybeSingle();
  if (error) throw error;
  return data;
}

/* ¿La sesión se inició con contraseña? (lista «amr» del token firmado por Supabase).
   Una sesión abierta con el enlace de recuperación NO: solo sirve para elegir la
   contraseña nueva. La base de datos aplica la misma regla (private.es_admin). */
function sesionConClave(sesion) {
  try {
    const datos = JSON.parse(atob(sesion.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return Array.isArray(datos.amr) && datos.amr.some((m) => m && m.method === "password");
  } catch (_) { return false; }
}

/* Cerrar sesión. Si el servidor dice que la sesión ya no existe (se cerró desde otro
   aparato o al recuperar la contraseña), igual se borra en este aparato. */
async function cerrarSesion(alcance) {
  const r = await app.sb.auth.signOut({ scope: alcance }).catch((e) => ({ error: e }));
  if (r && r.error) {
    try { localStorage.removeItem("rdtv-admin"); } catch (_) {}
    await app.sb.auth.signOut({ scope: "local" }).catch(() => {});
    app.usuario = null;
    mostrarLogin("Sesión cerrada.");
  }
}

async function entrar(sesion) {
  if (!sesionConClave(sesion)) { pantalla("nuevaClave"); $("nuevaClave1").focus(); return; }
  const admin = await verificarAdmin(sesion.user);
  if (!admin) {
    await cerrarSesion("local");
    mostrarLogin("Esta cuenta no tiene permiso de administrador.");
    return;
  }
  app.usuario = sesion.user;
  app.nombre = admin.nombre;
  $("usuarioNombre").textContent = admin.nombre;
  pantalla("panel");
  if (!location.hash || location.hash === "#") location.replace("#/inicio");
  else await navegar();
}

/* ---------- Navegación ---------- */

function rutaActual() {
  const partes = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (partes[0] === "albumes") partes[0] = "coberturas"; // enlaces viejos del panel
  const seccion = SECCIONES[partes[0]] ? partes[0] : "inicio";
  return { seccion, params: partes.slice(1) };
}

async function navegar() {
  if (!app.usuario) return;
  const { seccion, params } = rutaActual();
  document.querySelectorAll(".menu a").forEach((a) => a.classList.toggle("activo", a.dataset.seccion === seccion));
  document.body.classList.remove("menu-abierto");
  // Cada navegación dibuja en su propia zona: si una pantalla anterior termina
  // de cargar tarde (internet lento, toques rápidos), no tapa la actual.
  const principal = $("principal");
  const zona = h("div", { class: "seccion" }, h("p", { class: "cargando" }, "Cargando…"));
  vaciar(principal, zona);
  window.scrollTo(0, 0);
  try {
    await SECCIONES[seccion](zona, params);
    if (zona.isConnected) principal.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    if (zona.isConnected) vaciar(zona, h("p", { class: "error" }, errorAmigable(e)), boton("Reintentar", navegar, "btn--primary"));
  }
}

/* ---------- Inicio del panel: accesos grandes ---------- */

async function vistaInicio(main) {
  const acceso = (href, titulo, texto, clase = "") => h("a", { class: "acceso " + clase, href }, h("strong", {}, titulo), h("span", {}, texto));
  let pendiente = null;
  try { pendiente = JSON.parse(localStorage.getItem("rdtv-rapida-pendiente") || "null"); } catch (_) { /* nada */ }
  const recientes = h("ul", { class: "recientes" }, h("li", { class: "nota" }, "Cargando…"));
  const nombre = String(app.nombre || "").split(" ")[0];
  vaciar(main,
    encabezado({ titulo: nombre ? "Hola, " + nombre : "Hola", guia: "¿Qué querés hacer hoy? Tocá una opción." }),
    pendiente ? h("div", { class: "alerta alerta--suave" },
      h("span", {}, "Tenés una cobertura sin terminar: «" + pendiente.titulo + "»."),
      h("a", { class: "btn btn--primary", href: "#/publicar/continuar" }, "Continuar")) : null,
    h("nav", { class: "accesos", "aria-label": "Lo más usado" },
      acceso("#/publicar", "Publicar fotos", "Elegí el campeonato y las fotos. Listo.", "acceso--principal"),
      acceso("#/noticias/nuevo", "Escribir una noticia", "Título, texto y una foto."),
      acceso("#/envivo", "Transmitir en vivo", "Pegá el enlace de YouTube."),
      acceso("#/radio", "Radio en vivo", "Partido, marcador y audio.")),
    h("nav", { class: "accesos accesos--secundarios", "aria-label": "Revisar y corregir" },
      acceso("#/coberturas", "Mis coberturas", "Corregir o agregar fotos."),
      acceso("#/noticias", "Mis noticias", "Corregir o despublicar."),
      acceso("#/dias", "Coberturas del día", "Video resumen del día."),
      acceso("#/agenda", "Mi agenda", "Fechas, horarios y disponibilidad.")),
    h("section", { class: "bloque" }, h("h2", { text: "Lo último que se cargó" }), recientes));
  const { data, error } = await app.sb.from("albumes").select("id, titulo, fecha, estado, visible, fotos(count)").order("creado_en", { ascending: false }).limit(5);
  if (error) { vaciar(recientes, h("li", { class: "error" }, errorAmigable(error))); return; }
  vaciar(recientes, data.length ? data.map((a) => h("li", {},
    h("a", { href: "#/coberturas/" + a.id }, h("strong", {}, a.titulo),
      h("span", {}, [fechaCorta(a.fecha), (a.fotos && a.fotos[0] ? a.fotos[0].count : 0) + " fotos", a.estado === "publicada" && a.visible ? "En la web" : "Sin publicar"].filter(Boolean).join(" · ")))))
    : h("li", { class: "nota" }, "Todavía no hay coberturas."));
}

/* ---------- Mi cuenta ---------- */

function vistaCuenta(main) {
  const nueva = h("input", { type: "password", minlength: 10, autocomplete: "new-password", required: true });
  const repetir = h("input", { type: "password", minlength: 10, autocomplete: "new-password", required: true });
  const cambiar = h("button", { class: "btn btn--primary", type: "submit" }, "Cambiar contraseña");
  const form = h("form", { class: "form" },
    campo("Contraseña nueva", nueva, "Mínimo 10 caracteres. Mejor varias palabras al azar."),
    campo("Repetir contraseña", repetir),
    h("div", { class: "acciones" }, cambiar));
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    if (nueva.value !== repetir.value) { aviso("Las contraseñas no coinciden.", "error"); return; }
    await conBoton(cambiar, async () => {
      const { error } = await app.sb.auth.updateUser({ password: nueva.value });
      if (error) throw error;
      nueva.value = repetir.value = "";
      aviso("Contraseña cambiada.");
    }, "Cambiando…");
  });
  vaciar(main,
    encabezado({ titulo: "Mi cuenta", guia: "Cambiá tu contraseña o cerrá la sesión en otros dispositivos." }),
    h("section", { class: "bloque" },
      h("p", {}, h("strong", { text: app.nombre }), h("br"), app.usuario.email),
      form),
    h("section", { class: "bloque acceso-directo" },
      h("h2", { text: "Tener el panel en el celular" }),
      h("p", { class: "nota" }, "Así lo abrís con un toque, como una aplicación (ícono rojo «PANEL»)."),
      h("ul", { class: "pasos-lista" },
        h("li", {}, h("strong", { text: "iPhone (Safari): " }), "tocá el botón Compartir (cuadrado con flecha hacia arriba) → «Agregar a inicio» → «Agregar»."),
        h("li", {}, h("strong", { text: "Android (Chrome): " }), "tocá el menú ⋮ (arriba a la derecha) → «Agregar a la pantalla principal» o «Instalar aplicación»."))),
    h("section", { class: "zona-peligro" },
      h("h2", { text: "Seguridad" }),
      h("p", { class: "nota" }, "Si perdiste un celular o usaste una computadora ajena, cerrá la sesión en todos lados. Este dispositivo se cierra al instante; en los demás, el acceso se corta como máximo en una hora."),
      boton("Cerrar sesión en todos los dispositivos", (ev) => conBoton(ev.target, async () => {
        borrarTextosLocales();
        await cerrarSesion("global");
      }), "btn--peligro")));
}

/* ---------- Arranque ---------- */

async function iniciar() {
  seguirAreaVisible();
  let cfg;
  try {
    cfg = await configuracion();
  } catch (e) {
    mostrarError(e.message);
    return;
  }
  app.sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "rdtv-admin" }
  });

  app.sb.auth.onAuthStateChange((evento) => {
    if (evento === "SIGNED_OUT" && !app.cambiandoClave) {
      app.usuario = null;
      mostrarLogin("Sesión cerrada.");
    }
  });

  $("loginForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = $("loginBoton");
    $("loginMensaje").textContent = "";
    await conBoton(btn, async () => {
      const { data, error } = await app.sb.auth.signInWithPassword({
        email: $("loginCorreo").value.trim(),
        password: $("loginClave").value
      });
      $("loginClave").value = "";
      if (error) {
        $("loginMensaje").textContent = /invalid/i.test(error.message)
          ? "Correo o contraseña incorrectos."
          : errorAmigable(error);
        return;
      }
      await entrar(data.session);
    }, "Entrando…");
  });

  $("olvideBoton").addEventListener("click", mostrarRecuperar);
  $("recuperarVolver").addEventListener("click", () => mostrarLogin());
  $("recuperarForm").addEventListener("submit", pedirEnlace);
  $("nuevaClaveForm").addEventListener("submit", guardarClaveNueva);
  $("salir").addEventListener("click", () => { borrarTextosLocales(); cerrarSesion("local"); });
  $("menuBoton").addEventListener("click", () => document.body.classList.toggle("menu-abierto"));
  window.addEventListener("hashchange", navegar);

  // ¿Se abrió el enlace del correo de recuperación?
  const enlace = datosDelEnlace();
  if (enlace && enlace.error) {
    mostrarLogin(/expired|invalid/i.test(enlace.error + " " + enlace.detalle)
      ? "El enlace venció o ya se usó. Tocá «¿Olvidaste tu contraseña?» para pedir otro."
      : "No se pudo usar el enlace. Pedí otro con «¿Olvidaste tu contraseña?».");
    return;
  }
  if (enlace && enlace.tipo === "recovery" && enlace.access && enlace.refresh) {
    const { error } = await app.sb.auth.setSession({ access_token: enlace.access, refresh_token: enlace.refresh });
    if (error) { mostrarLogin("El enlace venció o ya se usó. Tocá «¿Olvidaste tu contraseña?» para pedir otro."); return; }
    // Hasta que elija la contraseña nueva, el panel no se abre (aunque recargue la página)
    try { sessionStorage.setItem("rdtv-recuperando", "1"); } catch (_) {}
    pantalla("nuevaClave");
    $("nuevaClave1").focus();
    return;
  }

  try {
    const { data } = await app.sb.auth.getSession();
    let recuperando = false;
    try { recuperando = sessionStorage.getItem("rdtv-recuperando") === "1"; } catch (_) {}
    if (data.session && recuperando) { pantalla("nuevaClave"); $("nuevaClave1").focus(); }
    else if (data.session) await entrar(data.session);
    else mostrarLogin();
  } catch (e) {
    mostrarLogin(errorAmigable(e));
  }
}

iniciar();
