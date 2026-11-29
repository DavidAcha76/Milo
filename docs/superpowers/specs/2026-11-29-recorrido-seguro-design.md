# Recorrido seguro: cómo Praxis maneja cada operación

**Estado:** aprobado el 29 de noviembre de 2026.

## Intención

Las personas que usan Praxis y el jurado tienen que poder ver, dentro de la app, que el consultor no puede mover dinero por su cuenta. Hoy las garantías existen en el código (catálogo cerrado en `shared/belo-consultor.mjs`, cotización reconocida y vigente en `shared/praxis-guard.mjs:76` y `shared/praxis-guard.mjs:99`, reglas con reserva en transacción en `shared/praxis-guard.mjs:92`, aprobación final en belo y registro escrito solo por el servidor), pero la interfaz solo las menciona en frases sueltas. El registro de decisiones (`src/belo/Rules.js:107`) muestra un estado y una frase, no el camino que recorrió la operación.

Un diagrama que solo afirma que es seguro es una promesa. Mostrar, en cada operación real, en qué paso se detuvo y por qué es evidencia.

## Objetivos

- Una explicación del recorrido en la pestaña Guía: los pasos por los que pasa toda operación, cada uno con la garantía que da y lo que frena, en lenguaje simple.
- En cada entrada del registro de decisiones, una tira con los mismos pasos que marca cuáles pasó la operación, en cuál se detuvo o espera, y cuáles no alcanzó.
- Funciona igual en la cuenta ficticia, para que el jurado reproduzca el caso de `docs/superpowers/specs/2026-11-28-reglas-y-registro-design.md`: con 500 USDC y un mínimo de 100, un pago de 200 queda detenido en «Tus reglas» con la razón, y uno de 130 queda esperando en «Tu aprobación en belo».

## No objetivos

- Registrar los rechazos que hoy no llegan al registro (cotización desconocida o vencida, sesión sin permiso de operar). Siguen mostrándose como error en pantalla.
- Animaciones de recorrido, gráficos o un panel de seguridad aparte.
- Cambios en el servidor, en la base o en el formato guardado de las decisiones.

## Anti-objetivos

- Afirmar en la interfaz algo que el código no garantiza. Cada frase de la guía debe corresponder a una comprobación real, y debe ser cierta tanto en la web como en la app nativa (en la web el token queda cifrado en el servidor; en la app nativa queda en el almacenamiento seguro del teléfono).
- Que el estado se entienda solo por color: cada paso lleva texto y la tira tiene una etiqueta accesible.
- Un look de «escudo de seguridad» genérico: candados, gradientes, insignias.

## Restricciones

- La tira se calcula a partir de lo que ya guarda cada decisión (`shared/praxis-rules.mjs:148`): estado, comprobaciones hechas, razones, reglas que la permitieron y saldo leído al liquidarse. Las decisiones viejas deben verse bien sin migrar nada.
- Usa los componentes y colores de `src/ui.js` y `src/belo/components.js`; no se agregan dependencias.
- Textos en español rioplatense, como el resto de la app.

## Enfoques considerados

- **A. Solo explicación en la Guía.** Barato y sin riesgo, pero es una afirmación sin evidencia.
- **B. Explicación más tira por operación en el registro (elegido).** Reutiliza datos ya guardados, funciona en la demo y muestra al jurado el punto exacto donde una regla frenó un pago. Cuesta un componente nuevo y tocar el registro.

Rodrigo eligió B el 29 de noviembre de 2026.

## Diseño decidido

Cinco pasos, siempre en este orden y con el mismo nombre en la Guía y en el registro:

1. **Solo lo permitido.** Praxis únicamente usa las herramientas del catálogo de belo y los permisos que la persona concedió al conectar.
2. **Cotización de belo.** Toda operación parte de una cotización de belo vigente que Praxis reconoce; una vencida o desconocida no avanza.
3. **Tus reglas.** Praxis comprueba operación habilitada, tope por operación, presupuesto del mes y mínimo a conservar, y reserva el importe en una sola transacción.
4. **Tu aprobación en belo.** Praxis solo solicita la operación; el dinero se mueve cuando la persona la aprueba en belo.
5. **Resultado.** belo informa el desenlace y Praxis lee el saldo real después.

Correspondencia entre estado de la decisión y la tira:

| Estado guardado | Pasos 1–2 | Paso 3 | Paso 4 | Paso 5 |
|---|---|---|---|---|
| Bloqueada | pasados | detenida, con las razones | no alcanzado | no alcanzado |
| Aprobación solicitada | pasados | pasado, con las reglas que la permitieron | esperando | no alcanzado |
| Rechazada | pasados | pasado | detenida: belo la rechazó | no alcanzado |
| Vencida | pasados | pasado | detenida: la aprobación venció | no alcanzado |
| Completada | pasados | pasado | pasado | pasado; si ya se leyó el saldo, lo muestra |

La correspondencia es una función pura en `shared/praxis-rules.mjs`, junto a la que describe cada decisión, con prueba en `tests/praxis-rules.test.mjs` que cubre los cinco estados y una decisión vieja sin campos opcionales.

En la Guía, una sección nueva «Cómo te protege Praxis» con los cinco pasos verticales: número, nombre, la garantía en una frase y qué frena. En el registro, cada entrada suma la tira compacta (en el teléfono, los cinco pasos en una fila con el nombre del paso donde se detuvo o espera escrito debajo; en escritorio, con los cinco nombres) por encima de la frase que ya existe.

## Queda a criterio de quien implementa

- Forma exacta de los marcadores de paso y espaciado, siguiendo la escala de 4/8 y el radio único del proyecto.
- Si la sección de la Guía va antes o después de la lista actual de recorridos.
- Redacción final de cada frase, mientras se mantenga verificable contra el código.
