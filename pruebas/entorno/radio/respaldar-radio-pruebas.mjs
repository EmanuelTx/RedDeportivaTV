// Respaldo de la RADIO en la base de PRUEBAS (tablas, claves SIN huellas y definiciones de funciones) antes de
// una migración. Solo lectura. Escribe fuera del repositorio: %LOCALAPPDATA%\RedDeportivaTV-dev\respaldos-pruebas\<etiqueta>
//   node radio/respaldar-radio-pruebas.mjs <etiqueta>
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ejecutar } from "../ejecutar-sql.mjs";

const etiqueta = (process.argv[2] || "radio").replace(/[^\w.-]/g, "_");
const D = path.join(process.env.LOCALAPPDATA, "RedDeportivaTV-dev", "respaldos-pruebas", `${new Date().toISOString().slice(0, 10)}_${etiqueta}`);
fs.mkdirSync(D, { recursive: true });
const consultas = {
  "public_radio.json": "select coalesce(json_agg(t), '[]') as v from public.radio t",
  "public_radio_patrocinadores.json": "select coalesce(json_agg(t), '[]') as v from public.radio_patrocinadores t",
  "public_radio_sesiones.json": "select coalesce(json_agg(t), '[]') as v from public.radio_sesiones t",
  "public_radio_muestras.json": "select coalesce(json_agg(t), '[]') as v from public.radio_muestras t",
  "public_escudos.json": "select coalesce(json_agg(t), '[]') as v from public.escudos t",
  "private_radio_sondeo.json": "select coalesce(json_agg(t), '[]') as v from private.radio_sondeo t",
  "private_radio_claves_sin_huellas.json": "select coalesce(json_agg(json_build_object('id', id, 'nombre', nombre, 'prefijo', prefijo, 'creada_en', creada_en, 'ultimo_uso', ultimo_uso, 'revocada_en', revocada_en)), '[]') as v from private.radio_claves",
  "estructura_radio.json": "select json_agg(json_build_object('tabla', table_schema || '.' || table_name, 'columna', column_name, 'tipo', data_type) order by table_schema, table_name, ordinal_position) as v from information_schema.columns where table_name like 'radio%'",
  "funciones_radio.sql": "select string_agg(pg_get_functiondef(p.oid), E';\\n\\n' order by p.proname) as v from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname like '%radio%'",
};
const manifiesto = {};
for (const [archivo, sql] of Object.entries(consultas)) {
  const r = await ejecutar(sql);
  const filas = Array.isArray(r) ? r.at(-1).rows : r.rows;
  const v = filas[0].v;
  const texto = typeof v === "string" ? v : JSON.stringify(v, null, 1);
  fs.writeFileSync(path.join(D, archivo), texto);
  manifiesto[archivo] = { bytes: Buffer.byteLength(texto), sha256: crypto.createHash("sha256").update(texto).digest("hex") };
}
fs.writeFileSync(path.join(D, "MANIFIESTO.json"), JSON.stringify({ fecha: new Date().toISOString(), base: "PRUEBAS", archivos: manifiesto }, null, 2));
console.log(D);
for (const [a, m] of Object.entries(manifiesto)) console.log(`  ${a} · ${m.bytes} bytes`);
process.exit(0);
