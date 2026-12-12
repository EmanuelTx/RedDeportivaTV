# RedDeportiva Radio — API para RDTV Broadcast Studio

**Estado:** la API existe en la web (rama `radio-en-vivo`) y está probada con pedidos simulados.
**Broadcast Studio NO se modificó**: este documento son los requisitos para integrarlo más adelante.

## Autenticación

* En el panel: **Radio en vivo → Claves para RDTV Broadcast Studio → Crear clave**.
  La clave (`rdtvr_` + 64 hexadecimales) se muestra **una sola vez**.
* La base guarda solo su huella SHA-256; Cloudflare no guarda nada. Se pueden tener hasta 5 vigentes
  y revocarlas desde el panel (deja de funcionar al instante).
* Cada pedido: `Authorization: Bearer rdtvr_…`. Solo HTTPS. Sin CORS (servidor a servidor: Broadcast
  Studio corre en Node, no en un navegador). Respuestas con `Cache-Control: no-store`.
* Broadcast Studio debe guardar la clave en su configuración local (no en el código ni en registros).

## Endpoints

Base: `https://lareddeportivatv.com/api/radio/control`

| Método | Cuerpo | Qué hace |
|---|---|---|
| `GET` | — | Estado actual (no cambia nada) |
| `POST` | `{"accion": "...", "datos": {...}}` (JSON, máx. 4 KB) | Aplica un cambio y devuelve el estado |

### Acciones

| Acción | `datos` | Efecto |
|---|---|---|
| `estado` | `{}` | Igual que GET |
| `partido` | `{"partido_id": "uuid" \| null, "local": "…", "visitante": "…", "titulo": "…"}` (todos opcionales) | Partido y nombres (80/80/120 caracteres) |
| `marcador` | `{"local": 0-99, "visitante": 0-99}` o ambos `null` | Marcador (o lo quita) |
| `reloj` | `{"accion": "iniciar" \| "pausar" \| "fijar" \| "ocultar", "segundos": 0-36000, "periodo": "2T"}` | Reloj del partido. `fijar` exige `segundos`; si el reloj corría, sigue corriendo desde ese valor |
| `periodo` | `{"periodo": "1T" \| null}` | Texto corto (24) |
| `habilitar` | `{"habilitada": true \| false}` | Prende/apaga la radio en la web (no detiene el codificador) |
| `calidad` | `{"kbps": 64 \| 96 \| 128}` | Informa la calidad que emite el codificador |
| `latido` | `{"estado": "texto opcional"}` | «Sigo vivo» del codificador; el panel lo muestra |

### Respuesta (200)

```json
{
  "ok": true,
  "estado": {
    "habilitada": true, "calidad_kbps": 96, "partido_id": "…", "local": null, "visitante": null, "titulo": null,
    "marcador": [2, 1], "periodo": "2T",
    "reloj": { "segundos": 1200, "desde": "2026-12-12T21:05:00Z", "visible": true },
    "servidor": { "comprobado_en": "…", "recibe_audio": true, "oyentes": 37 },
    "actualizado_en": "…"
  }
}
```

`servidor` lo actualiza el sondeo por minuto de Supabase (puede tener hasta ~60 s de atraso).
El reloj se calcula como `segundos + (ahora − desde)` cuando `desde` no es nulo.

### Errores

| Código | Cuándo |
|---|---|
| 401 | Falta la clave, formato inválido, o clave revocada/inexistente |
| 405 | Método distinto de GET/POST |
| 413 | Cuerpo de más de 4 KB |
| 415 | POST sin `Content-Type: application/json` |
| 400 | JSON mal formado |
| 422 | Acción desconocida o datos fuera de rango |
| 502 / 503 | La base no respondió o falta configuración (reintentar con espera) |

## Requisitos para Broadcast Studio (cuando se integre)

1. **Origen de datos**: Broadcast Studio ya lee de vMix (TCP 8099) los nombres del marcador, los goles
   y el reloj. Enviar `marcador` solo **cuando cambia** (no en cada lectura) y `reloj` solo en eventos
   (inicio, pausa, corrección), no cada segundo: la web calcula el reloj sola.
2. **Latido**: `latido` cada 30–60 s mientras el codificador emite, con un estado corto
   (p. ej. `"FFmpeg ok · 96 kbps · 2 h 03 min"`).
3. **Inicio/fin de la emisión**: Broadcast Studio puede lanzar/cerrar FFmpeg (ver `RADIO_INSTALACION.md`)
   y llamar `habilitar`. La web NO mostrará «en vivo» hasta que Icecast confirme el audio, así que el
   orden no genera falsos positivos.
4. **Conexión del codificador**: consultar `GET` cada 30 s; si `servidor.recibe_audio` es `false`
   con FFmpeg en marcha durante más de 90 s → alerta «la radio no llega al servidor».
5. **Oyentes**: `servidor.oyentes` (actualizado por minuto).
6. **Reintentos**: ante 502/503 o error de red, reintentar con espera creciente (2, 4, 8, 16, 30 s).
   Ante 401: detener los envíos y avisar «clave revocada o inválida». Ante 422: no reintentar
   (error de datos) y registrar el mensaje.
7. **Escudos**: la web los toma de `public.escudos` por nombre de equipo (cargados en el panel).
   Subir escudos desde Broadcast Studio queda para una etapa posterior (requeriría otra acción).
8. **Seguridad**: la clave nunca en registros ni capturas; nunca la contraseña de Icecast en la web.

## Ejemplos

```bash
curl -s https://lareddeportivatv.com/api/radio/control -H "Authorization: Bearer $RDTV_CLAVE"

curl -s -X POST https://lareddeportivatv.com/api/radio/control \
  -H "Authorization: Bearer $RDTV_CLAVE" -H "Content-Type: application/json" \
  -d '{"accion":"marcador","datos":{"local":2,"visitante":1}}'
```
