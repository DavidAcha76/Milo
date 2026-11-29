# Reglas, bloqueo y registro de decisiones

**Estado:** aprobado el 28 de noviembre de 2026.

## Intención

El reto exige que la persona defina qué puede hacer el agente, sus límites y su presupuesto (RF-01), que una operación prohibida no se ejecute y que cada decisión quede explicada y auditable (RF-03, RF-04, paso 7 del flujo sugerido en `Banca-Agentica/banca-agentica.md`). Hoy Praxis solo restringe por los permisos que belo concede en el login (`shared/belo-actions.mjs:5`), y el mínimo a conservar de `quoteImpact` (`shared/praxis-plans.mjs:394`) se muestra como aviso sin bloquear (`src/belo/Payments.js:223`). Falta además un historial de decisiones: `src/belo/approval.js` guarda solo la aprobación en curso.

El caso del jurado (`Banca-Agentica/praxis/docs/01-alcance-producto.md:48`) debe funcionar: con 500 USDC y un mínimo de 100, un pago de 200 queda bloqueado y uno de 130 se permite.

## Objetivos

- La persona configura, por cuenta: tipos de operación habilitados (Pix, transferencia, conversión) y, por moneda, presupuesto mensual, tope por operación y mínimo a conservar.
- Una operación que incumple una regla no llega a solicitar aprobación en belo, y la pantalla dice la razón exacta y, cuando aplica, el máximo permitido.
- Cada decisión queda registrada con una frase en lenguaje simple: qué, a quién, cuánto, qué reglas se comprobaron y el resultado.

## No objetivos

- Excepciones puntuales por encima del presupuesto.
- Tarjetas, suscripciones y detección de cobros anómalos.
- Validación en un backend propio.

## Anti-objetivos

- Que una pantalla nueva o un recorrido existente pueda confirmar una operación sin pasar por la comprobación.
- Cálculos con números de punto flotante: los importes siguen como cadenas decimales y se comparan con las unidades menores de `shared/belo-finance.mjs`.

## Restricciones

- En el teléfono la app llama directamente al MCP de belo (`src/belo/rpc.js:80`); solo la web pasa por el proxy de Metro. No hay servidor propio.
- El cliente real (`src/belo/rpc.js`) y el de la demo (`src/belo/demo.js`) exponen la misma función `call`; todas las confirmaciones (`confirm_transfer`, `confirm_pix_payout`, `confirm_swap`) pasan por ahí.
- La persistencia por cuenta ya usa AsyncStorage en `src/BeloWorkspace.js`.

## Enfoques considerados

- **A. Comprobar en la app, en el punto único `client.call`.** Elegido. Funciona en teléfono y web, cubre formularios y consultor. Límite: una app modificada podría saltarlo; la aprobación en belo sigue siendo la segunda barrera. Se presenta así en el pitch.
- **B. Además, en el proxy de Metro.** Descartado: requiere reglas guardadas en servidor y solo protege la web.
- **C. Backend propio por el que pasen todas las llamadas.** Descartado para esta entrega: servicio nuevo con manejo de credenciales, inviable antes del 1 de diciembre. Queda como paso siguiente.

## Diseño decidido

- **Comprobación pura en `shared/`.** Recibe reglas, cotización (tipo de operación y débitos por moneda), saldos y el gasto del mes, y devuelve si está permitida y la lista de razones. Las razones incluyen el máximo permitido cuando se puede calcular (por ejemplo, saldo menos mínimo, presupuesto restante o tope).
- **Dos puntos de control.** `src/belo/Payments.js` ejecuta la comprobación después de cotizar, deshabilita el botón de aprobación y muestra la razón. El cliente envuelve `call` y vuelve a comprobar antes de cualquier `confirm_*`; si falla, lanza un error con la razón y no llama a belo.
- **Registro por cuenta** en AsyncStorage. Cada entrada: fecha, operación, destino, débitos, reglas comprobadas, resultado (bloqueado, aprobación solicitada, completado, fallido, vencido) y la frase explicativa. El estado se actualiza cuando el seguimiento de la operación llega a un estado final.
- **Gasto del mes** calculado desde el registro: suma de débitos por moneda de las entradas completadas o con aprobación solicitada del mes calendario en curso.
- **Interfaz:** dos pestañas nuevas junto a las existentes en `src/BeloWorkspace.js`, «Reglas» para editar y «Registro» para leer, de la más reciente a la más antigua.
- **Pruebas** en `tests/` para la comprobación (incluido el caso del jurado, presupuesto agotado, tope, operación deshabilitada, moneda sin regla) y para la construcción y actualización de entradas del registro.

## Queda a criterio de quien implementa

- Valores por defecto de las reglas para una cuenta nueva (sin reglas configuradas, nada se restringe salvo lo que ya restringe belo).
- Redacción exacta de las frases, siguiendo el voseo y el tono de la interfaz actual.
- Límite de entradas conservadas en el registro.
