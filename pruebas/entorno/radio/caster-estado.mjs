// SOLO PRUEBAS · ¿El estado público de Caster.fm sirve para el «al aire» de la web y de Broadcast Studio?
//   node pruebas/entorno/radio/caster-estado.mjs https://<servidor>:<puerto> /<montaje>
// Lee https://<servidor>:<puerto>/admin/publicstats.json (público, sin contraseña) y lo pasa por el MISMO
// lector que usa la web (functions/_lib/radio.js › leerIcecast). No usa ni pide contraseñas.
import { leerIcecast } from '../../../functions/_lib/radio.js';
const [, , base, montaje = '/'] = process.argv;
if (!base) { console.log('Uso: node caster-estado.mjs https://servidor:puerto /montaje'); process.exit(1); }
const urls = [`${base.replace(/\/$/, '')}/admin/publicstats.json`, `${base.replace(/\/$/, '')}/status-json.xsl`];
for (const u of urls) {
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
    const texto = await r.text();
    console.log(`\n${u} → HTTP ${r.status} · ${r.headers.get('content-type')} · CORS: ${r.headers.get('access-control-allow-origin') ?? '(ninguno)'}`);
    let j = null; try { j = JSON.parse(texto); } catch { console.log('  no es JSON:', texto.slice(0, 200)); continue; }
    console.log('  claves:', Object.keys(j).join(', '), j.icestats ? `· icestats: ${Object.keys(j.icestats).join(', ')}` : '');
    const s = j?.icestats?.source; const lista = Array.isArray(s) ? s : s ? [s] : [];
    for (const x of lista) console.log(`  montaje: ${x.listenurl ?? '(sin listenurl)'} · oyentes: ${x.listeners ?? '—'} · desde: ${x.stream_start_iso8601 ?? '—'}`);
    console.log('  Lector de la web →', JSON.stringify(leerIcecast(j, montaje)));
  } catch (e) { console.log(`\n${u} → no responde (${e.message})`); }
}
