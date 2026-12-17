/* =========================================================
   EN VIVO en la portada (versión Cloudflare).
   Consulta /api/en-vivo (video de YouTube + radio) y muestra:
   · Transmisión con video activa: el panel grande debajo del menú, con
     «Ver transmisión en vivo» y, si la radio está al aire, «Escuchar».
   · Solo radio al aire: el módulo «Al aire» con «Escuchar» (y «Ver» si hay
     enlace al video).
   · Nada al aire: una barra discreta «No estamos al aire».
   Los cuatro casos: video y radio → «Ver» y «Escuchar»; solo video → «Ver»;
   solo radio → «Escuchar»; nada → «No estamos al aire». Son independientes:
   si el servidor de radio falla, el video se sigue mostrando igual.
   El estado se vuelve a consultar cada 30 s y al volver a la pestaña (solo con la página a la vista;
   si el reproductor de radio ya consultó hace poco, se usa su respuesta, y la respuesta propia se le
   pasa al reproductor: todos los indicadores muestran lo mismo). El «en vivo» de la radio lo
   confirma el servidor de audio (no un botón): nunca se muestra un
   reproductor roto ni un indicador falso. NO reproduce nada solo.
   ========================================================= */
(function () {
  "use strict";
  if (location.protocol === "file:") return;
  var cabecera = document.getElementById("header");
  var aire = document.getElementById("aire");
  if (!cabecera) return;

  var PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  var OIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>';
  var firma = "";
  var desfase = 0;          // hora del servidor − hora del teléfono
  var ultimo = 0;           // última respuesta recibida (propia o del reproductor)

  /* Marcador sincronizado con el audio de la radio (ver js/radio.js). */
  var repinte = null;
  function marcadorVisible(r) {
    if (r.cambio && r.cambio.en) {
      var falta = Date.parse(r.cambio.en) + (r.retraso || 0) * 1000 - (Date.now() + desfase);
      if (falta > 0) {
        clearTimeout(repinte);
        repinte = setTimeout(function () { firma = ""; if (ultimoDato) aplicar(ultimoDato, true); }, Math.min(falta + 100, 61000));
        return r.cambio.previo || null;
      }
    }
    return r.marcador || null;
  }
  var ultimoDato = null;

  function el(tag, clase, texto) {
    var e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  function botonEscuchar(radio, clase) {
    var b = el("button", clase);
    b.type = "button";
    b.setAttribute("data-radio-escuchar", "");
    b.setAttribute("data-audio-url", radio.audio_url);
    return b;
  }

  /* ---------- Panel grande (hay video) ---------- */
  function pintarPanel(t, radio) {
    var viejo = document.querySelector(".envivo");
    if (viejo) viejo.remove();
    var panel = el("section", "envivo");
    panel.setAttribute("aria-labelledby", "envivoTitulo");
    var dentro = el("div", "container envivo__inner");

    var media = el("a", "envivo__media");
    media.href = t.url; media.target = "_blank"; media.rel = "noopener";
    media.setAttribute("aria-label", "Ver la transmisión en vivo en YouTube: " + t.titulo);
    if (t.id && /^[A-Za-z0-9_-]{11}$/.test(t.id)) {
      var img = el("img");
      img.alt = ""; img.width = 480; img.height = 360; img.decoding = "async"; img.fetchPriority = "high";
      img.src = "https://i.ytimg.com/vi/" + t.id + "/hqdefault.jpg";
      media.appendChild(img);
      var grande = new Image();
      grande.onload = function () { if (grande.naturalWidth > 600) img.src = grande.src; };
      grande.src = "https://i.ytimg.com/vi/" + t.id + "/maxresdefault.jpg";
    } else {
      media.appendChild(el("span", "envivo__sinfoto", "TV"));
    }
    var bug = el("span", "envivo__bug");
    bug.appendChild(el("span", "envivo__punto"));
    bug.appendChild(document.createTextNode("En vivo"));
    bug.firstChild.setAttribute("aria-hidden", "true");
    media.appendChild(bug);
    var play = el("span", "envivo__play");
    play.setAttribute("aria-hidden", "true");
    play.innerHTML = PLAY;
    media.appendChild(play);

    var info = el("div", "envivo__info");
    info.appendChild(el("p", "envivo__etiqueta", "Transmisión en directo"));
    var titulo = el("h2", "envivo__titulo", t.titulo);
    titulo.id = "envivoTitulo";
    info.appendChild(titulo);
    var conRadio = radio && radio.al_aire && radio.audio_url;
    info.appendChild(el("p", "envivo__texto", conRadio
      ? "Miralo en YouTube o escuchá solo el audio, con muchos menos datos."
      : "Seguí el partido en vivo por YouTube. Se abre en una pestaña nueva."));
    var botones = el("div", "envivo__botones");
    var boton = el("a", "envivo__boton");
    boton.href = t.url; boton.target = "_blank"; boton.rel = "noopener";
    boton.innerHTML = PLAY;
    boton.appendChild(document.createTextNode("Ver transmisión en vivo"));
    botones.appendChild(boton);
    if (conRadio) {
      var oir = botonEscuchar(radio, "envivo__boton envivo__boton--oir");
      oir.innerHTML = OIR;
      oir.appendChild(document.createTextNode("Escuchar en vivo"));
      botones.appendChild(oir);
    }
    info.appendChild(botones);

    dentro.appendChild(media);
    dentro.appendChild(info);
    panel.appendChild(dentro);
    document.body.classList.add("hay-envivo");
    cabecera.after(panel);
  }

  /* ---------- Módulo «Al aire» de la portada ---------- */
  function escudo(nombre, ruta) {
    var s = el("span", "rr-escudo");
    if (ruta) {
      var i = el("img"); i.src = ruta; i.alt = ""; i.width = 48; i.height = 48; i.decoding = "async";
      s.appendChild(i);
    } else {
      var ini = String(nombre || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(function (p) { return p[0]; }).join("").toUpperCase();
      s.appendChild(el("span", "rr-monograma", ini || "?"));
    }
    return s;
  }

  function pintarAire(radio) {
    if (!aire) return;
    aire.innerHTML = "";
    aire.className = "aire";
    if (radio && radio.al_aire && radio.audio_url) {
      aire.classList.add("aire--vivo");
      var cab = el("div", "aire__cab");
      cab.appendChild(el("span", "rr-placa", "En vivo"));
      var torneo = [radio.campeonato || radio.titulo, radio.categoria, radio.jornada].filter(Boolean).join(" · ");
      if (torneo) cab.appendChild(el("span", "aire__torneo", torneo));
      aire.appendChild(cab);
      if (radio.local && radio.visitante) {
        var p = el("div", "aire__partido");
        var l = el("div", "aire__equipo"); l.appendChild(escudo(radio.local, radio.escudo_local)); l.appendChild(el("b", "", radio.local));
        var g = el("div", "aire__goles");
        var m = marcadorVisible(radio);
        if (m) { g.appendChild(document.createTextNode(m[0])); g.appendChild(el("i", "", "–")); g.appendChild(document.createTextNode(m[1])); }
        else g.textContent = "vs";
        var v = el("div", "aire__equipo aire__equipo--der"); v.appendChild(escudo(radio.visitante, radio.escudo_visitante)); v.appendChild(el("b", "", radio.visitante));
        p.appendChild(l); p.appendChild(g); p.appendChild(v);
        aire.appendChild(p);
      } else {
        aire.appendChild(el("h2", "aire__titulo", radio.titulo || "Estamos al aire"));
      }
      var op = el("div", "aire__opciones");
      if (radio.video_url) {
        var ver = el("a", "aire__opcion aire__opcion--ver");
        ver.href = radio.video_url; ver.target = "_blank"; ver.rel = "noopener";
        ver.innerHTML = PLAY + "<span><strong>Ver en vivo</strong><small>Video en YouTube</small></span>";
        op.appendChild(ver);
      }
      var oir = botonEscuchar(radio, "aire__opcion aire__opcion--oir");
      var kbps = radio.calidad_kbps || 96;
      oir.innerHTML = OIR + "<span><strong>Escuchar en vivo</strong><small>Solo audio · ≈" + Math.round(kbps * 0.45) + " MB por hora</small></span>";
      op.appendChild(oir);
      aire.appendChild(op);
    } else {
      var barra = el("p", "aire__barra");
      var punto = el("i", "rr-punto"); punto.setAttribute("aria-hidden", "true");
      barra.appendChild(punto);
      barra.appendChild(el("strong", "", "No estamos al aire"));
      barra.appendChild(el("span", "", "Cuando transmitamos un partido, acá vas a poder verlo o escucharlo."));
      var ag = el("a", "", "Ver la agenda"); ag.href = "/agenda/";
      barra.appendChild(ag);
      aire.appendChild(barra);
    }
    aire.hidden = false;
  }

  function aplicar(d, repinte) {
    // La hora del servidor solo se toma de una respuesta recién llegada (un repintado reusa datos viejos)
    if (!repinte) { ultimoDato = d; ultimo = Date.now(); if (d.ahora) desfase = Date.parse(d.ahora) - Date.now(); }
    var video = d.en_vivo && d.en_vivo[0];
    var radio = d.radio || null;
    var nueva = JSON.stringify([video || null, radio && [radio.al_aire, radio.audio_url, radio.local, radio.visitante, marcadorVisible(radio), radio.titulo, radio.campeonato, radio.video_url, radio.escudo_local, radio.escudo_visitante]]);
    if (nueva === firma) return;
    firma = nueva;
    if (video) {
      pintarPanel(video, radio);
      if (aire) { aire.hidden = true; aire.innerHTML = ""; }
    } else {
      var viejo = document.querySelector(".envivo");
      if (viejo) { viejo.remove(); document.body.classList.remove("hay-envivo"); }
      pintarAire(radio);
    }
  }

  /* Estado DIRECTO desde Supabase (public.en_vivo_publico), igual que el reproductor (js/radio.js):
     no gasta el cupo diario de Functions de Cloudflare del resto del sitio. Si falla, /api/en-vivo
     (misma respuesta) y se reintenta la directa a los 2 minutos. */
  var CFG_PUBLICA = "rdtv-sb-publica";
  var directoFallaHasta = 0;
  function configPublica() {
    try {
      var c = JSON.parse(localStorage.getItem(CFG_PUBLICA) || "null");
      if (c && c.url && c.key && Date.now() - c.t < 12 * 3600 * 1000) return Promise.resolve(c);
    } catch (_) { /* sin copia */ }
    return fetch("/api/config", { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.configurado || !/^https:\/\//.test(j.supabaseUrl || "") || !j.supabaseKey) throw new Error("sin configuración pública");
        var c = { url: j.supabaseUrl.replace(/\/$/, ""), key: j.supabaseKey, t: Date.now() };
        try { localStorage.setItem(CFG_PUBLICA, JSON.stringify(c)); } catch (_) { /* modo privado */ }
        return c;
      });
  }
  function estadoDirecto() {
    return configPublica().then(function (c) {
      var h = { apikey: c.key, Accept: "application/json", "Accept-Profile": "public" };
      if (c.key.indexOf("eyJ") === 0) h.Authorization = "Bearer " + c.key;
      return fetch(c.url + "/rest/v1/rpc/en_vivo_publico", { headers: h, cache: "no-store" });
    }).then(function (r) {
      if (!r.ok) throw new Error("directo " + r.status);
      return r.json();
    }).then(function (d) {
      if (!d || typeof d !== "object" || !("radio" in d)) throw new Error("respuesta inválida");
      return d;
    });
  }
  function estadoServidor() {
    return fetch("/api/en-vivo", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; });
  }
  function pedir() {
    if (Date.now() < directoFallaHasta) return estadoServidor();
    return estadoDirecto().catch(function () { directoFallaHasta = Date.now() + 120000; return estadoServidor(); });
  }

  function consultar() {
    pedir()
      .then(function (d) {
        if (!d) return;
        aplicar(d);
        try { document.dispatchEvent(new CustomEvent("rdtv:estado-portada", { detail: d })); } catch (_) { /* nada */ }
      })
      .catch(function () { /* sin cambios: nunca un estado inventado */ });
  }

  consultar();
  // El reproductor de radio comparte sus respuestas: no hace falta consultar dos veces
  document.addEventListener("rdtv:estado", function (e) { if (e.detail && cabecera.isConnected) aplicar(e.detail); });
  // Actualización automática mientras la portada está a la vista
  var cada = setInterval(function () {
    if (!document.getElementById("header")) { clearInterval(cada); return; }   // se navegó a otra página
    if (!document.hidden && cabecera.isConnected && Date.now() - ultimo > 25000) consultar();
    else if (!cabecera.isConnected) clearInterval(cada);
  }, 30000);
  // Al volver a la pestaña (o desbloquear el teléfono) se mira enseguida si empezó o terminó una emisión
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && cabecera.isConnected && Date.now() - ultimo > 10000) consultar();
  });
})();
