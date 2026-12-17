// M10 · El navegador lee el estado DIRECTO de Supabase (public.en_vivo_publico) y no gasta Functions de Cloudflare.
// Contra la base de PRUEBAS real y el servidor local (node servidor-local.mjs, puerto 8140).
//   node radio/probar-estado-directo.mjs
// Comprueba: misma forma que /api/en-vivo · sin consultas a /api/en-vivo mientras la directa funciona ·
// respaldo automático a /api/en-vivo si la directa falla · «al aire» según la base (Broadcast Studio / sondeo) ·
// la portada y la página /radio/ cambian solas al empezar y terminar · deja la base como estaba.
import { abrir, BASE } from "../navegador.mjs";
import { fileURLToPath } from "node:url";

const N = process.execPath;
const { execFileSync } = await import("node:child_process");
const sql = (q) => execFileSync(N, ["ejecutar-sql.mjs", "--sql", q], { encoding: "utf8", cwd: fileURLToPath(new URL("..", import.meta.url)) });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let bien = 0, mal = 0;
const ok = (c, t, d = "") => { c ? bien++ : mal++; console.log(`  ${c ? "✔" : "✘"} ${t}${d ? " · " + d : ""}`); };
const hasta = async (fn, ms, cada = 500) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await esperar(cada); } return null; };

// Estado previo de la radio de PRUEBAS (se restaura al final)
sql(`drop table if exists private._radio_antes_prueba; create table private._radio_antes_prueba as select * from public.radio where id = 1;
  update public.radio set habilitada = false, local = 'Prueba Local', visitante = 'Prueba Visitante', estado_url = null,
    audio_url = coalesce(audio_url, 'https://radio.ejemplo.test/vivo') where id = 1;`);

try {
  const { contexto, cerrar } = await abrir({ directo: true });
  const pedidos = { directo: 0, api: 0 };
  contexto.on("request", (r) => {
    if (/\/rest\/v1\/rpc\/en_vivo_publico/.test(r.url())) pedidos.directo++;
    if (/\/api\/en-vivo/.test(r.url())) pedidos.api++;
  });
  const p = await contexto.newPage();
  const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.goto(BASE + "/", { waitUntil: "load" });
  await esperar(1500);
  ok(pedidos.directo >= 1, "La portada consulta el estado directo en Supabase", `${pedidos.directo} consulta(s)`);
  ok(pedidos.api === 0, "Sin consultas a /api/en-vivo (no se gasta el cupo de Cloudflare)", `${pedidos.api}`);
  const forma = await p.evaluate(async () => {
    const c = JSON.parse(localStorage.getItem("rdtv-sb-publica"));
    const r = await fetch(c.url + "/rest/v1/rpc/en_vivo_publico", { headers: { apikey: c.key } });
    return { ok: r.ok, d: await r.json() };
  });
  ok(forma.ok && Array.isArray(forma.d.en_vivo) && forma.d.radio && typeof forma.d.ahora === "string", "Respuesta con la forma de /api/en-vivo ({en_vivo, radio, ahora})");
  ok(forma.d.radio.al_aire === false, "Radio deshabilitada → fuera del aire");

  // Empieza la emisión: Broadcast Studio habilita y avisa «FFmpeg ok…» (sin dirección de estado → decide el aviso de BS)
  sql(`update public.radio set habilitada = true, encoder_latido = now(), encoder_estado = 'FFmpeg ok · 96 kbps · 00:00:05' where id = 1;`);
  const d1 = await p.evaluate(async () => { const c = JSON.parse(localStorage.getItem("rdtv-sb-publica")); return (await (await fetch(c.url + "/rest/v1/rpc/en_vivo_publico", { headers: { apikey: c.key } })).json()).radio; });
  ok(d1.al_aire === true && d1.local === "Prueba Local", "Con Broadcast Studio confirmando → al aire en la base", `servidor: ${d1.servidor}`);
  const tInicio = await hasta(async () => /Escuchar en vivo|ESCUCHAR EN VIVO/i.test(await p.locator("body").innerText()), 45000, 1000);
  ok(tInicio !== null, "La portada muestra la radio al aire sola (sin recargar)", tInicio !== null ? `${Math.round(tInicio / 1000)} s` : "no apareció");

  // Aviso de BS vencido (BS se cerró de golpe) → fuera del aire
  sql(`update public.radio set encoder_latido = now() - interval '200 seconds' where id = 1;`);
  const d2 = await p.evaluate(async () => { const c = JSON.parse(localStorage.getItem("rdtv-sb-publica")); return (await (await fetch(c.url + "/rest/v1/rpc/en_vivo_publico", { headers: { apikey: c.key } })).json()).radio; });
  ok(d2.al_aire === false, "Sin aviso de Broadcast Studio por 150 s → fuera del aire (nunca un estado falso)");
  // Reconectando (BS avisa otro estado)
  sql(`update public.radio set encoder_latido = now(), encoder_estado = 'Reconectando · el servidor no responde' where id = 1;`);
  const d3 = await p.evaluate(async () => { const c = JSON.parse(localStorage.getItem("rdtv-sb-publica")); return (await (await fetch(c.url + "/rest/v1/rpc/en_vivo_publico", { headers: { apikey: c.key } })).json()).radio; });
  ok(d3.al_aire === false, "Broadcast Studio reconectando → fuera del aire");
  // Termina
  sql(`update public.radio set habilitada = false where id = 1;`);
  const tFin = await hasta(async () => !/Escuchar en vivo|ESCUCHAR EN VIVO/i.test(await p.locator("body").innerText()), 45000, 1000);
  ok(tFin !== null, "Al terminar, la portada lo refleja sola", tFin !== null ? `${Math.round(tFin / 1000)} s` : "sigue mostrando la radio");
  ok(pedidos.api === 0, "En todo el recorrido: 0 consultas a /api/en-vivo", `${pedidos.directo} directas`);

  // Respaldo: la directa falla → /api/en-vivo
  await contexto.route(/\/rest\/v1\/rpc\/en_vivo_publico/, (r) => r.abort());
  const p2 = await contexto.newPage();
  const antes = pedidos.api;
  await p2.goto(BASE + "/", { waitUntil: "load" });
  await esperar(1500);
  ok(pedidos.api > antes, "Si la consulta directa falla, la web usa /api/en-vivo sola", `${pedidos.api - antes} consulta(s)`);
  ok(errores.length === 0, "Sin errores en la página", errores.join(" | "));
  await cerrar();
} finally {
  // Restaurar la radio de PRUEBAS como estaba (sin mostrar direcciones)
  sql(`update public.radio r set habilitada = a.habilitada, audio_url = a.audio_url, estado_url = a.estado_url, local = a.local,
         visitante = a.visitante, encoder_latido = a.encoder_latido, encoder_estado = a.encoder_estado
       from private._radio_antes_prueba a where r.id = 1; drop table private._radio_antes_prueba;`);
  console.log("Radio de PRUEBAS restaurada como estaba.");
}
console.log(`\n${bien}/${bien + mal} correctas`);
process.exit(mal ? 1 : 0);
