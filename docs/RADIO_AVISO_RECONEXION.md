# Radio con Caster.fm gratuito: qué pasa cuando la emisión se corta y vuelve

Rama `radio-en-vivo`, solo en la web de pruebas. **Sin publicar.**

## Por qué el reproductor no puede reconectarse solo

1. **No podemos manejar el reproductor de Caster.** El plan gratuito solo permite insertar su reproductor oficial, que es un marco (iframe) de otro dominio. La web no puede leer su estado, darle PLAY ni enterarse de que se cortó. Las condiciones no permiten modificarlo ni sacar el enlace directo del audio, así que no se puede usar nuestro reproductor con el audio de Caster.
2. **Los navegadores no dejan arrancar audio sin un toque.** Aunque recargáramos el reproductor de Caster cuando vuelve la emisión, el teléfono no lo dejaría sonar hasta que la persona toque PLAY. En iPhone, además, con la pantalla bloqueada no hay forma de mostrar nada.
3. **Recargar siempre cortaría a quien sigue escuchando.** La web no sabe si el reproductor de cada oyente se cortó: Caster a veces se recupera solo en cortes cortos. Si lo recargáramos, se cortaría también a quien no lo necesitaba.

## Qué se implementó

La web consulta el estado de la radio cada 15 s mientras el reproductor de Caster está abierto (cada 60 s con la pestaña en segundo plano). Cuando detecta que **la emisión se cortó y volvió**, muestra un aviso:

> «La transmisión se restableció. Si dejaste de escuchar, pulsá PLAY para continuar.»

Detecta la vuelta de dos maneras:
- vio el corte («fuera del aire») y después la vuelta;
- la emisión volvió con otra hora de inicio, aunque el corte fue tan corto que la consulta no llegó a verlo.

Cómo se muestra:

- **Panel abierto:** franja roja arriba del reproductor de Caster, con ✕ para cerrarla.
- **Panel minimizado:** la barra inferior dice «Volvió · tocá PLAY» con un punto rojo que late (corto para que entre entero en un celular; la frase completa queda en el panel). Comprobado también con el **reproductor oficial de Caster** (16/12/2026, `pruebas/entorno/radio/probar-caster-oficial.mjs`: corte y vuelta reales, aviso a los 21–22 s del corte, sin recargar el reproductor).
- **Se retira solo** al tocar el reproductor (para dar PLAY), con la ✕ o a los 3 minutos.
- **No toca el reproductor:** no lo recarga, no lo reemplaza, no le cambia nada. Quien sigue escuchando no nota más que la franja.
- Solo aparece si la persona abrió el reproductor. A quien solo mira la página no le aparece.
- Se anuncia a los lectores de pantalla sin robar el foco.
- Respeta «reducir movimiento».

## Pruebas (simuladas)

`pruebas/entorno/radio/probar-caster.mjs`: **77/77** en computadora y celular, de las cuales 22 son nuevas para el aviso:
- sin corte no hay aviso; durante el corte tampoco;
- al volver aparece con el texto pedido;
- no recarga el reproductor (mismo marco y ningún pedido nuevo a Caster);
- la barra minimizada también avisa;
- la ✕ lo cierra;
- la misma emisión no repite el aviso;
- un corte corto entre consultas también lo dispara;
- tocar el reproductor lo retira.

`pruebas/entorno/radio/probar-radio.mjs` (nuestro reproductor propio): sin cambios de comportamiento.

**Qué falta comprobar con equipos reales:** con Caster y un celular de verdad, cortar la emisión 1 minuto desde Broadcast Studio y ver el aviso. Depende de que el estado de Caster informe la hora de inicio (`stream_start_iso8601`, estándar de Icecast). Si no la informa, el aviso igual aparece cuando el corte dura más de 15 s.

## Ajustes visuales hechos durante la demostración

- El aviso ocupa todo el ancho arriba del reproductor y no lo comprime.
- En celulares, el escudo va arriba del nombre del equipo en el aviso «En vivo» de la portada. Así los nombres largos («Libre Sport Caaguazú») ya no se cortan a mitad de palabra.

Demostración visual: `docs/demo-radio-web/index.html`, generada con `pruebas/entorno/radio/demo-radio-web.mjs`.
