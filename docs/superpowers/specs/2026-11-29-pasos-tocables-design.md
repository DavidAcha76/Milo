# Pasos tocables en el registro de decisiones

## Intención

Quien mira una decisión del registro (el jurado, una persona usuaria) tiene que poder tocar cada paso de la tira y ver por qué la operación se detuvo ahí, o qué comprobó ese paso. Hoy la tira de `src/belo/SafetySteps.js` es estática y las razones aparecen mezcladas en el párrafo de debajo (`src/belo/Rules.js:121`).

Este diseño amplía `docs/superpowers/specs/2026-11-29-recorrido-seguro-design.md`: allí la animación del recorrido era un no objetivo; acá se agrega solo una transición corta de apertura. Los anti-objetivos de ese diseño siguen vigentes.

## Objetivos

- Cada paso de la tira es un botón. Al tocarlo se abre, debajo de la tira, un bloque con el título del paso, su estado y la explicación. Un solo paso abierto a la vez; tocar el paso abierto lo cierra.
- El paso donde la operación se detuvo se abre por defecto. Decisión de quien implementa, a confirmar: el paso donde espera (aprobación pendiente en belo) también se abre por defecto, porque es el mismo caso de "dónde quedó". Una operación completada no abre ninguno.
- Funciona igual en la web y en la app nativa, y en la cuenta ficticia.

## No objetivos

- Popovers, una línea de tiempo vertical o un rediseño del registro.
- Datos nuevos por paso: cambios en el servidor, en la base o en el formato guardado de las decisiones.
- Tocar la sección de la Guía (`SafetyGuide`).

## Anti-objetivos

- Mostrar en un paso algo que la decisión guardada no respalda. Los pasos sin dato propio de la operación muestran la garantía y lo que frena, tal como ya están escritos en `SAFETY_STEPS` (`shared/praxis-rules.mjs:295`).
- Que el estado se entienda solo por color o por número.
- Mostrar las mismas razones dos veces en la misma entrada.

## Qué muestra cada paso

- «Tus reglas» detenido (estado blocked): las razones guardadas en la decisión.
- «Tus reglas» pasado: qué reglas la permitieron y lo que queda, el mismo texto que hoy arma la explicación de reglas.
- «Tu aprobación en belo» detenido: que belo la rechazó o no la completó (failed) o que la aprobación venció (expired). belo no da más detalle y no se inventa.
- «Tu aprobación en belo» esperando: que la solicitud está pendiente de tu aprobación en belo.
- Pasos 1, 2 y 5, y cualquier paso pasado sin dato propio: la garantía del paso.
- Paso no alcanzado: que la operación no llegó a ese paso, y lo que ese paso habría comprobado.

El párrafo bajo la tira conserva la frase de qué pasó con la operación; la parte de reglas (razones o reglas que la permitieron) pasa al detalle del paso «Tus reglas», para no repetirla.

## Enfoques considerados

- **Panel de detalle bajo la tira (elegido).** Componente pequeño con `Pressable`, igual en web y nativo, mantiene el registro compacto y reemplaza al párrafo de reglas en vez de duplicarlo.
- Popover sobre el paso. Descartado: posicionamiento frágil en React Native, tapa entradas vecinas en el teléfono y es más difícil por teclado y lector de pantalla.
- Línea de tiempo vertical por entrada. Descartado: mucho más alto por entrada y cambia el layout del registro, no solo la tira.

## Restricciones

- El texto de cada paso se calcula en `shared/praxis-rules.mjs`, junto a la tira actual, a partir de lo que ya guarda cada decisión; las decisiones viejas se ven bien sin migrar. Esa función lleva test.
- Accesibilidad: cada paso es un botón con su número, título y estado en la etiqueta y su estado expandido; foco visible con el anillo existente de `src/ui.js`; área táctil mínima de 44 px. En el teléfono, donde la tira no muestra títulos, el detalle sí lo muestra.
- Movimiento: aparición del detalle entre 150 y 200 ms con salida suave, solo opacidad y desplazamiento; sin animación si el sistema pide reducir movimiento.
- Colores, radio y componentes de `src/ui.js` y `src/belo/components.js`; sin dependencias nuevas. Textos en español rioplatense.

## Queda a criterio de quien implementa

- Forma exacta del paso seleccionado (borde, fondo o subrayado) dentro de la paleta existente.
- Redacción final de cada frase, mientras sea verificable contra el código.
- Pasada final de unslop sobre la tira y el detalle.
