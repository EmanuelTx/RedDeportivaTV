# Publicar `portal-profesional` y activar la recuperación de contraseña en producción

**Hecho el 05/12/2026 con autorización del dueño:** M5 y M6 aplicadas en producción,
`cloudflare-prueba` en 593781c, SMTP de producción con la clave propia
`supabase-produccion-smtp`, plantilla en español, Redirect URL
`https://lareddeportivatv.com/admin/`, mínimo de contraseña 10, enlace de 1 hora.
Límite de administradores: producción 3 (sin cambios), pruebas 4.
Lo que sigue abajo queda como registro del procedimiento.
Sin claves ni contraseñas en este archivo (el repositorio es público).

## Lo que ya quedó listo (no hay que repetirlo)

- Resend: subdominio `envios.lareddeportivatv.com` verificado (región São Paulo),
  sin seguimiento de clics ni aperturas, sin recepción de correos.
- Cloudflare DNS: 4 registros nuevos (DKIM `resend._domainkey.envios`,
  CNAME `rsend.envios` y `send.envios` en «Solo DNS», DMARC `_dmarc.envios`).
  Los registros anteriores (raíz, www, verificación de Google) no cambiaron.
- Plantilla del correo: `supabase/plantillas/recuperar-clave.html`
  (asunto: `Elegí tu contraseña nueva · RedDeportivaTV`).

## Orden recomendado

### 1. Migraciones en la base de producción (una por vez)

| Migración | Huella | Qué hace | Reversión |
|---|---|---|---|
| M6 `20261205000200_admin_solo_con_clave` | `2bc3d48a7f6c6de5` | Los permisos de administrador solo valen con sesión iniciada con contraseña (la sesión del enlace de recuperación no puede leer borradores, crear, editar, borrar ni subir fotos). | `privado\reversion-m6-produccion.sql` (probada en pruebas) |
| M5 `20261205000100_descarga_fotos` | `2bd53eb6ff5e9ac4` | Opción «Permitir descargar fotos» por cobertura, apagada por omisión. | `privado\reversion-m5-produccion.sql` (probada en pruebas) |

Las huellas se recalculan al aprobar (los saltos de línea de Windows las cambian).
Procedimiento: agregar la huella a `pruebas/entorno/migraciones-aprobadas.json` y
ejecutar `node produccion-sql.mjs --aplicar-migracion <archivo>`.

M6 y las sesiones de tus padres: el panel publicado solo permite entrar con
contraseña, así que sus sesiones actuales siguen funcionando. Si alguna no fuera
de contraseña, el único efecto sería tener que volver a entrar.

### 2. Publicar el código

Unir `portal-profesional` en `cloudflare-prueba` (la rama de producción de
Cloudflare Pages). Nunca `main`. Revisar después la portada, una cobertura, una
noticia, un campeonato y el panel.

### 3. Correo de recuperación en el Supabase de PRODUCCIÓN

1. Resend → API keys → nueva clave `supabase-produccion-smtp`, permiso
   «Sending access», dominio `envios.lareddeportivatv.com` (separada de la de pruebas).
2. Supabase producción → Authentication → Emails → SMTP Settings:
   remitente `no-responder@envios.lareddeportivatv.com`, nombre `RedDeportivaTV`,
   servidor `smtp.resend.com`, puerto `465`, usuario `resend`;
   la contraseña (la clave) la pega el dueño.
3. Templates → Reset password: asunto y cuerpo de la plantilla del repositorio.
4. URL Configuration → Redirect URLs: `https://lareddeportivatv.com/admin/`
   (el Site URL ya es `https://lareddeportivatv.com`).
5. Dejar la vigencia del enlace en 3600 segundos (1 hora).
6. Recomendado: subir el mínimo de contraseña del servidor de 6 a 10 (el panel ya
   exige 10). No afecta las contraseñas actuales.

### 4. Prueba en producción sin tocar las cuentas de tus padres

- Pedir el enlace para un correo inexistente: debe mostrar el mismo mensaje
  y Resend no debe registrar ningún envío.
- La prueba completa con correo real necesita una cuenta de prueba en
  producción (el límite es 3 administradores; hoy hay 2). Decisión del dueño.

## Límites conocidos (dichos tal cual)

- Al cambiar la contraseña se cierran todas las sesiones, pero un acceso ya emitido
  en otro aparato sigue valiendo hasta que vence: **como máximo 1 hora**.
  En ese tiempo, con M6, ese acceso sigue siendo de contraseña (vieja); no hay forma
  de cortarlo antes sin acortar la duración de los accesos en Supabase.
- Resend gratis: 100 correos por día, 3.000 por mes. Supabase con SMTP propio:
  30 correos por hora (ajustable).
- Aviso de cuota de Supabase: la organización superó la cuota del ciclo anterior;
  el ciclo nuevo empieza el 10/12 y habría restricciones desde el 31/12/2026 si sigue excedida.
