/* =========================================================
   Visor de fotos (portada y páginas de cobertura).
   - Abre cualquier foto de una galería (.gallery__btn) y permite
     recorrer las demás con flechas, teclado (← → Esc) o deslizando
     el dedo. Contador «15 de 48».
   - Ampliar: doble toque / doble clic, pellizcar con dos dedos o el
     botón «Ampliar». Con la foto ampliada se la mueve arrastrando.
   - Galerías de cobertura (data-enlaces): cada foto tiene su enlace
     directo (?foto=15) para compartirla; al abrir ese enlace, el visor
     se abre en esa foto. «Descargar» solo aparece si la cobertura lo
     permite (data-descarga) y entrega la foto de la web, no el original.
   - Precarga solo la foto anterior y la siguiente.
   - Sin librerías; usa el <dialog id="lightbox"> de la página.
   ========================================================= */
(function () {
  "use strict";
  var dlg = document.getElementById("lightbox");
  if (!dlg || typeof dlg.showModal !== "function") return;

  var reducir = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M15 5l-7 7 7 7"/></svg>';
  var CRUZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg>';
  var I_COMPARTIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>';
  var I_LUPA = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21M10.5 7.5v6M7.5 10.5h6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  var I_BAJAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 10l5 5 5-5M5 20h14"/></svg>';

  dlg.className = "lightbox visor";
  dlg.innerHTML =
    '<div class="visor__escenario"><img class="visor__img" id="lightboxImg" alt="" decoding="async" draggable="false"></div>' +
    '<div class="visor__herramientas">' +
      '<button class="visor__accion" type="button" data-accion="compartir" hidden>' + I_COMPARTIR + '<span>Compartir</span></button>' +
      '<button class="visor__accion" type="button" data-accion="ampliar" aria-pressed="false">' + I_LUPA + '<span>Ampliar</span></button>' +
      '<a class="visor__accion" data-accion="descargar" href="#" download hidden>' + I_BAJAR + '<span>Descargar</span></a>' +
    '</div>' +
    // Las flechas van en la barra: en celular quedan debajo de la foto;
    // en computadora el CSS las ubica a los costados, fuera de la foto.
    '<div class="visor__barra">' +
      '<button class="visor__btn visor__btn--prev" type="button" aria-label="Foto anterior">' + FLECHA + '</button>' +
      '<p class="visor__contador" aria-live="polite"></p><p class="visor__texto" id="lightboxCaption"></p>' +
      '<button class="visor__btn visor__btn--next" type="button" aria-label="Foto siguiente">' + FLECHA.replace("M15 5l-7 7 7 7", "M9 5l7 7-7 7") + '</button>' +
    '</div>' +
    '<p class="visor__aviso" role="status" hidden></p>' +
    '<button class="visor__cerrar" id="lightboxClose" type="button" aria-label="Cerrar">' + CRUZ + '</button>';

  var escenario = dlg.querySelector(".visor__escenario");
  var img = dlg.querySelector(".visor__img");
  var prev = dlg.querySelector(".visor__btn--prev");
  var next = dlg.querySelector(".visor__btn--next");
  var contador = dlg.querySelector(".visor__contador");
  var texto = dlg.querySelector(".visor__texto");
  var bCompartir = dlg.querySelector('[data-accion="compartir"]');
  var bAmpliar = dlg.querySelector('[data-accion="ampliar"]');
  var bDescargar = dlg.querySelector('[data-accion="descargar"]');
  var avisoVisor = dlg.querySelector(".visor__aviso");
  var lista = [];
  var actual = 0;
  var opciones = {};

  /* ---- Ampliación (zoom) ---- */
  var escala = 1, px = 0, py = 0;
  function aplicarZoom(animado) {
    img.classList.toggle("visor__img--zoom", escala > 1);
    img.classList.toggle("visor__img--suave", Boolean(animado));
    img.style.transform = escala > 1 ? "translate(" + px + "px," + py + "px) scale(" + escala + ")" : "";
    bAmpliar.setAttribute("aria-pressed", escala > 1 ? "true" : "false");
    bAmpliar.querySelector("span").textContent = escala > 1 ? "Achicar" : "Ampliar";
  }
  function limitar() {
    var r = { width: img.offsetWidth * escala, height: img.offsetHeight * escala };
    var ancho = r.width / (escala || 1), alto = r.height / (escala || 1);
    var mx = Math.max(0, (ancho * escala - window.innerWidth) / 2 + 40);
    var my = Math.max(0, (alto * escala - window.innerHeight) / 2 + 40);
    px = Math.max(-mx, Math.min(mx, px));
    py = Math.max(-my, Math.min(my, py));
  }
  function zoomEn(nueva, cx, cy, animado) {
    var r = escenario.getBoundingClientRect();
    var ox = (cx == null ? r.left + r.width / 2 : cx) - (r.left + r.width / 2);
    var oy = (cy == null ? r.top + r.height / 2 : cy) - (r.top + r.height / 2);
    nueva = Math.max(1, Math.min(4, nueva));
    // Mantener bajo el dedo el mismo punto de la foto
    px = ox - (ox - px) * (nueva / escala);
    py = oy - (oy - py) * (nueva / escala);
    escala = nueva;
    if (escala === 1) { px = 0; py = 0; }
    limitar();
    aplicarZoom(animado);
  }
  function sinZoom() { escala = 1; px = 0; py = 0; aplicarZoom(false); }

  function precargar(i) {
    if (i < 0 || i >= lista.length) return;
    var p = new Image();
    p.src = lista[i].src;
  }

  function enlaceFoto(i) {
    return location.origin + location.pathname + "?foto=" + (i + 1);
  }

  function mostrar(i, efecto) {
    if (i < 0 || i >= lista.length) return;
    actual = i;
    var f = lista[i];
    escala = 1; px = 0; py = 0;
    img.classList.remove("visor__img--der", "visor__img--izq", "visor__img--abre", "visor__img--vuelve", "visor__img--arrastre", "visor__img--zoom", "visor__img--suave");
    img.style.transform = "";
    img.style.opacity = "";
    bAmpliar.setAttribute("aria-pressed", "false");
    bAmpliar.querySelector("span").textContent = "Ampliar";
    img.src = f.src;
    img.alt = f.alt || "";
    if (efecto && !reducir.matches) { void img.offsetWidth; img.classList.add("visor__img--" + efecto); }
    contador.textContent = (i + 1) + " de " + lista.length;
    contador.hidden = lista.length < 2;
    texto.textContent = f.cap || "";
    prev.disabled = i === 0;
    next.disabled = i === lista.length - 1;
    if (opciones.descarga) {
      bDescargar.href = f.src;
      bDescargar.setAttribute("download", (opciones.nombre || "reddeportivatv") + "-foto-" + (i + 1) + ".jpg");
    }
    if (opciones.enlaces) {
      try { history.replaceState(history.state, "", "?foto=" + (i + 1) + location.hash); } catch (_) { /* sin historial */ }
    }
    precargar(i + 1);
    precargar(i - 1);
  }

  function abrir(fotos, i, opc) {
    lista = fotos;
    opciones = opc || {};
    bCompartir.hidden = !opciones.enlaces;
    bDescargar.hidden = !opciones.descarga;
    avisoVisor.hidden = true;
    mostrar(i, "abre");
    dlg.classList.remove("visor--cerrando");
    document.documentElement.classList.add("visor-abierto");
    dlg.showModal();
  }

  function cerrar() {
    if (!dlg.open || dlg.classList.contains("visor--cerrando")) return;
    var fin = function () {
      dlg.classList.remove("visor--cerrando");
      dlg.close();
    };
    if (opciones.enlaces) {
      try { history.replaceState(history.state, "", location.pathname + location.hash); } catch (_) { /* sin historial */ }
    }
    if (reducir.matches) { fin(); return; }
    dlg.classList.add("visor--cerrando");
    setTimeout(fin, 170);
  }

  function avisar(t) {
    avisoVisor.textContent = t;
    avisoVisor.hidden = false;
    clearTimeout(avisar.t);
    avisar.t = setTimeout(function () { avisoVisor.hidden = true; }, 2500);
  }

  bCompartir.addEventListener("click", function () {
    var url = enlaceFoto(actual);
    var titulo = "Foto " + (actual + 1) + " de " + lista.length + (opciones.titulo ? " · " + opciones.titulo : "");
    if (navigator.share) {
      navigator.share({ title: titulo, url: url }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { avisar("Enlace de la foto copiado. Pegalo en WhatsApp o Facebook."); },
        function () { prompt("Copiá el enlace de la foto:", url); });
    } else {
      prompt("Copiá el enlace de la foto:", url);
    }
  });
  bAmpliar.addEventListener("click", function () {
    if (escala > 1) zoomEn(1, null, null, true); else zoomEn(2.5, null, null, true);
  });

  dlg.addEventListener("close", function () { document.documentElement.classList.remove("visor-abierto"); });
  dlg.addEventListener("cancel", function (e) { e.preventDefault(); cerrar(); }); // Esc
  dlg.querySelector(".visor__cerrar").addEventListener("click", cerrar);
  prev.addEventListener("click", function () { mostrar(actual - 1, "izq"); });
  next.addEventListener("click", function () { mostrar(actual + 1, "der"); });
  dlg.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight") { e.preventDefault(); mostrar(actual + 1, "der"); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); mostrar(actual - 1, "izq"); }
    else if (e.key === "+" || e.key === "=") { zoomEn(escala + 0.75, null, null, true); }
    else if (e.key === "-") { zoomEn(escala - 0.75, null, null, true); }
  });
  // Tocar el fondo (fuera de la foto y de los controles) cierra el visor
  dlg.addEventListener("click", function (e) {
    if (e.target === dlg || e.target === escenario || e.target.classList.contains("visor__barra")) cerrar();
  });
  // Doble clic (computadora): ampliar en ese punto / volver
  var ultimoTipo = "mouse";
  img.addEventListener("dblclick", function (e) {
    e.preventDefault();
    if (ultimoTipo === "touch") return; // en celular lo atiende el doble toque

    if (escala > 1) zoomEn(1, null, null, true); else zoomEn(2.5, e.clientX, e.clientY, true);
  });
  // Rueda del mouse con Ctrl (o gesto de trackpad): ampliar
  escenario.addEventListener("wheel", function (e) {
    if (!e.ctrlKey && escala === 1) return;
    e.preventDefault();
    zoomEn(escala * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY, false);
  }, { passive: false });

  /* ---- Gestos: deslizar, arrastrar, pellizcar, doble toque ----
     Sin ampliar: a los costados = anterior / siguiente; hacia abajo = cerrar.
     Ampliada: un dedo mueve la foto; dos dedos ajustan el tamaño. */
  var punteros = {};
  var inicioX = null, inicioY = 0, dx = 0, dy = 0, arrastrando = false;
  var pellizco = null, base = { px: 0, py: 0 }, ultimoToque = 0;
  function cantidad() { return Object.keys(punteros).length; }
  function distancia() {
    var k = Object.keys(punteros), a = punteros[k[0]], b = punteros[k[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function centro() {
    var k = Object.keys(punteros), a = punteros[k[0]], b = punteros[k[1]];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  escenario.addEventListener("pointerdown", function (e) {
    if (e.target !== img) return;
    ultimoTipo = e.pointerType;
    punteros[e.pointerId] = { x: e.clientX, y: e.clientY };
    try { img.setPointerCapture(e.pointerId); } catch (_) { /* sin captura: igual funciona */ }
    if (cantidad() === 2) {
      pellizco = { d: distancia(), escala: escala };
      inicioX = null; arrastrando = false;
      return;
    }
    // Doble toque en celular
    if (e.pointerType === "touch") {
      var ahora = Date.now();
      if (ahora - ultimoToque < 300) {
        ultimoToque = 0;
        if (escala > 1) zoomEn(1, null, null, true); else zoomEn(2.5, e.clientX, e.clientY, true);
        inicioX = null;
        return;
      }
      ultimoToque = ahora;
    }
    inicioX = e.clientX; inicioY = e.clientY; dx = 0; dy = 0; arrastrando = false;
    base = { px: px, py: py };
  });
  escenario.addEventListener("pointermove", function (e) {
    if (!punteros[e.pointerId]) return;
    punteros[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (pellizco && cantidad() === 2) {
      var c = centro();
      zoomEn(pellizco.escala * distancia() / pellizco.d, c.x, c.y, false);
      return;
    }
    if (inicioX === null) return;
    dx = e.clientX - inicioX;
    dy = e.clientY - inicioY;
    if (escala > 1) {
      px = base.px + dx; py = base.py + dy;
      limitar();
      aplicarZoom(false);
      return;
    }
    if (!arrastrando && (Math.abs(dx) > 8 || dy > 8)) {
      arrastrando = Math.abs(dx) > Math.abs(dy) ? (lista.length > 1 ? "lado" : false) : (dy > 0 ? "abajo" : false);
    }
    if (!arrastrando) return;
    img.classList.add("visor__img--arrastre");
    if (arrastrando === "abajo") {
      img.style.transform = "translateY(" + Math.max(dy, 0) + "px) scale(" + (1 - Math.min(dy / 2000, .1)) + ")";
      img.style.opacity = String(1 - Math.min(dy / 400, .5));
      return;
    }
    var borde = (actual === 0 && dx > 0) || (actual === lista.length - 1 && dx < 0);
    img.style.transform = "translateX(" + (borde ? dx / 3 : dx) + "px)";
    img.style.opacity = String(1 - Math.min(Math.abs(dx) / 600, .35));
  });
  function soltar(e) {
    delete punteros[e.pointerId];
    if (pellizco) {
      if (cantidad() < 2) { pellizco = null; if (escala < 1.05) zoomEn(1, null, null, true); }
      inicioX = null;
      return;
    }
    if (inicioX === null) return;
    var umbral = Math.min(90, window.innerWidth * 0.18);
    inicioX = null;
    if (escala > 1 || !arrastrando) { arrastrando = false; return; }
    if (arrastrando === "abajo" && dy >= 100) { arrastrando = false; cerrar(); return; }
    if (arrastrando === "lado" && dx <= -umbral && actual < lista.length - 1) mostrar(actual + 1, "der");
    else if (arrastrando === "lado" && dx >= umbral && actual > 0) mostrar(actual - 1, "izq");
    else {
      img.classList.remove("visor__img--arrastre");
      img.classList.add("visor__img--vuelve");
      img.style.transform = "";
      img.style.opacity = "";
    }
    arrastrando = false;
  }
  escenario.addEventListener("pointerup", soltar);
  escenario.addEventListener("pointercancel", soltar);

  /* ---- Abrir desde cualquier galería ---- */
  function fotosDe(grilla) {
    var botones = Array.prototype.slice.call(grilla.querySelectorAll(".gallery__btn"));
    return {
      botones: botones,
      fotos: botones.map(function (b) {
        var mini = b.querySelector("img");
        return {
          src: b.getAttribute("data-src") || (mini && (mini.currentSrc || mini.src)),
          alt: mini ? mini.alt : "",
          cap: b.getAttribute("data-caption") || ""
        };
      }),
      opc: {
        enlaces: grilla.getAttribute("data-enlaces") === "1",
        descarga: grilla.getAttribute("data-descarga") === "1",
        titulo: grilla.getAttribute("data-titulo") || "",
        nombre: (location.pathname.split("/").pop() || "reddeportivatv").slice(0, 60)
      }
    };
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest(".gallery__btn");
    if (!btn) return;
    var grilla = btn.closest(".gallery__grid") || btn.parentNode;
    var g = fotosDe(grilla);
    abrir(g.fotos, g.botones.indexOf(btn), g.opc);
  });

  /* ---- Enlace directo a una foto: /coberturas/<slug>?foto=15 ---- */
  var pedida = Number(new URLSearchParams(location.search).get("foto")) || 0;
  var grillaEnlaces = document.querySelector('.gallery__grid[data-enlaces="1"]');
  if (pedida && grillaEnlaces) {
    var g = fotosDe(grillaEnlaces);
    if (pedida >= 1 && pedida <= g.fotos.length) {
      var fig = document.getElementById("foto-" + pedida);
      if (fig) fig.scrollIntoView({ block: "center" });
      abrir(g.fotos, pedida - 1, g.opc);
    }
  }

  window.RDTVVisor = { abrir: abrir, cerrar: cerrar };
})();
