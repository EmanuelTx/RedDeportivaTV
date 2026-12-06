// Visitante anónimo directo contra la API de Supabase de PRUEBAS (sin pasar por la web)
const r0 = await fetch("http://localhost:8140/api/config"); const c = await r0.json();
const H = { apikey: c.supabaseKey, "Content-Type": "application/json", "Accept-Profile": "public", "Content-Profile": "public" };
const ok = (v, m) => console.log((v ? "OK  " : "FALLA ") + m);
let r = await fetch(c.supabaseUrl + "/rest/v1/agenda?select=*", { headers: H });
ok(r.status === 401 || r.status === 403, "leer tabla agenda como visitante → " + r.status + " " + (await r.text()).slice(0, 80));
r = await fetch(c.supabaseUrl + "/rest/v1/agenda", { method: "POST", headers: H, body: JSON.stringify({ titulo: "intruso", fecha: "2026-12-30" }) });
ok(r.status >= 400, "escribir en agenda como visitante → " + r.status);
r = await fetch(c.supabaseUrl + "/rest/v1/rpc/agenda_publica", { method: "POST", headers: H, body: JSON.stringify({ desde: "2026-11-30", hasta: "2027-01-10" }) });
const filas = await r.json(); const txt = JSON.stringify(filas);
ok(r.ok && filas.length > 0, "agenda_publica responde " + filas.length + " filas");
for (const secreto of ["semilla", "0981", "300.000", "Hotel Centro", "Evento empresa", "Cumpleaños", "Quincho", "Viaje familiar", "Encarnación", "suspendido", "notas", "creado_por"])
  ok(!txt.includes(secreto), "no aparece «" + secreto + "»");
r = await fetch(c.supabaseUrl + "/rest/v1/rpc/agenda_publica", { method: "POST", headers: H, body: JSON.stringify({ desde: "2026-01-01", hasta: "2026-12-31" }) });
ok(r.status === 400, "rango de un año rechazado → " + r.status);
r = await fetch("http://localhost:8140/api/agenda?mes=2026-12"); const t2 = await r.text();
ok(!/semilla|0981|Hotel Centro|Evento empresa|Viaje familiar/.test(t2), "/api/agenda sin datos privados");
