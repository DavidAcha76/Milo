# Pasos tocables — plan de implementación

> **Para quien ejecuta:** SUB-SKILL REQUERIDA: superpowers:subagent-driven-development o superpowers:executing-plans, tarea por tarea. Los pasos usan casillas (`- [ ]`). Antes de la tarea 2 (interfaz) cargar la skill `rodrigo-frontend`.

**Objetivo:** que cada paso de la tira del registro de decisiones se pueda tocar y muestre por qué la operación se detuvo ahí o qué comprobó, con el paso detenido o en espera abierto por defecto.

**Arquitectura:** el texto de cada paso se calcula en `decisionSteps` (`shared/praxis-rules.mjs:341`), que pasa a devolver un campo `detail` por paso. `describeDecision` gana una opción para omitir la parte de reglas, que el registro usa porque esa parte se muestra ahora en el detalle del paso. `StepStrip` (`src/belo/SafetySteps.js:17`) convierte cada paso en botón y dibuja el detalle bajo la tira.

**Stack:** React Native 0.88 + react-native-web 0.21, `Pressable`, `Animated` y `AccessibilityInfo` del núcleo de React Native (react-native-web implementa `isReduceMotionEnabled` con `prefers-reduced-motion`). Pruebas con `node --test tests/*.test.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-29-pasos-tocables-design.md`

## Restricciones globales

- Sin cambios en el servidor, en la base ni en el formato guardado de las decisiones; sin dependencias nuevas.
- Cada frase de un paso sale de lo que guarda la decisión o del texto existente de `SAFETY_STEPS`; nada inventado.
- El estado nunca se comunica solo por color o número: cada paso lleva título y estado en su etiqueta, y el detalle los muestra en texto.
- Área táctil mínima de 44 px por paso; foco visible con `focusRing` de `src/ui.js`.
- Aparición del detalle entre 150 y 200 ms, salida suave, solo opacidad y desplazamiento; sin animación si el sistema pide reducir movimiento.
- Colores de `C` en `src/ui.js`. Textos en español rioplatense con voseo. Commits en inglés, sin trailers.
- Este documento no lleva código: las pruebas se describen con sus valores exactos.

## Foco de revisión

1. **Decisión vieja** (`checked: []`, sin `allowedBy`) completada: el paso 3 muestra la garantía del paso, no «Reglas comprobadas: solo operación habilitada», que no consta. Prueba en la tarea 1.
2. **Bloqueada sin razones:** el detalle del paso 3 cae en el texto `stops` de ese paso, nunca en una cadena vacía. Prueba en la tarea 1.
3. **Estado desconocido:** los cinco pasos `pending` tienen detalle no vacío y ninguno se abre por defecto. Prueba en la tarea 1 (detalle); comprobación en la tarea 2 (apertura).
4. **Cambio de estado con la tira montada:** una solicitud que pasa de `requested` a `success` mientras se ve el registro vuelve a calcular qué paso abrir (no queda abierto el paso 4 de una operación ya completada). Comprobación en la tarea 2.
5. **Panel «Estado de la operación»** (`src/belo/Payments.js:524`) sigue mostrando la explicación completa con reglas, porque ahí no hay tira. Prueba en la tarea 1.

---

### Tarea 1: Detalle por paso y explicación sin reglas

**Archivos:**
- Modificar: `shared/praxis-rules.mjs` (`describeDecision` en la línea 279, `decisionSteps` en la línea 341)
- Pruebas: `tests/praxis-rules.test.mjs` (junto a las pruebas de recorrido, desde la línea 412; reutilizar el ayudante `logged`)

**Interfaces:**
- Produce: `decisionSteps(entry)` devuelve, por paso, `{ id, title, state, detail }`, con `detail` como cadena no vacía. Las pruebas existentes de `states` no cambian.
- Produce: `describeDecision(entry, money = plainMoney, { rules = true } = {})`. Con `rules: false` omite las razones de una bloqueada y la frase de `rulesExplained`; todo lo demás (operación, motivo, saldo después) queda igual.

Reglas del detalle, en este orden:
- `pending`: «No llegó a este paso.» seguido de un espacio y la `guarantee` del paso.
- Paso `rules` en `stopped`: las `reasons` unidas con un espacio; si está vacío, el `stops` del paso.
- Paso `rules` en `passed`: `rulesExplained(entry)`, salvo con la misma condición con la que `describeDecision` la omite hoy (`success` sin `allowedBy` como arreglo), donde va la `guarantee`.
- Paso `approval` en `stopped`: con `failed`, «belo rechazó o no completó la operación.»; con `expired`, «La aprobación venció en belo.»
- Paso `approval` en `waiting`: «La solicitud espera tu aprobación en belo. El dinero no se mueve hasta que la apruebes.»
- Cualquier otro caso: la `guarantee` del paso.

- [ ] **Paso 1: escribir las pruebas que fallan**
  - «detalle de una bloqueada»: `logged('blocked', { reasons: ['Te quedan 100 USDC del presupuesto del mes.'] })`; el detalle del paso 3 es exactamente esa razón, el de los pasos 1 y 2 es su `guarantee`, el del paso 4 empieza con «No llegó a este paso.»
  - «bloqueada sin razones usa lo que frena el paso»: `logged('blocked')`; el detalle del paso 3 es igual a `SAFETY_STEPS[2].stops`.
  - «detalle de una aprobación solicitada»: `logged('requested', { allowedBy: ['operación habilitada'] })`; paso 3 es «Lo permitieron tus reglas: operación habilitada. No tenés límites para esta moneda.» y paso 4 es el texto de espera de arriba.
  - «detalle de rechazada y vencida»: paso 4 de `logged('failed')` y de `logged('expired')` son los dos textos de arriba.
  - «decisión vieja completada no afirma reglas»: la entrada `old` de la prueba existente con `status: 'success'`; el detalle del paso 3 es `SAFETY_STEPS[2].guarantee`.
  - «estado desconocido tiene detalle»: `logged('raro')`; los cinco detalles empiezan con «No llegó a este paso.»
  - «describeDecision sin reglas»: con `decisionEntry(pixQuote('200'), jury('200'), 'blocked')` y `{ rules: false }` el resultado es solo la primera oración que hoy da la prueba «describeDecision bloqueada»; la solicitada de la prueba «describeDecision solicitada» con `{ rules: false }` no contiene «Lo permitieron»; sin opción, ambas siguen dando exactamente su texto actual.
- [ ] **Paso 2: correr y ver que fallan.** `node --test tests/praxis-rules.test.mjs` — fallan las nuevas, pasan las existentes.
- [ ] **Paso 3: implementar** el campo `detail` en `decisionSteps` y la opción `rules` en `describeDecision`, según las reglas de arriba.
- [ ] **Paso 4: correr `npm test`, `npm run typecheck` y `npm run lint`.** Todo en verde.
- [ ] **Paso 5: commit.** `feat(rules): explain each safety step of a logged decision`

### Tarea 2: Tira con pasos tocables

**Archivos:**
- Modificar: `src/belo/SafetySteps.js` (`StepStrip` y sus estilos)
- Modificar: `src/belo/Rules.js:120-121`

**Interfaces:**
- Consume: `decisionSteps(entry)[i].detail` y `describeDecision(entry, moneyText, { rules: false })` de la tarea 1.

- [ ] **Paso 1: botones.** Cada paso de la tira es un `Pressable` con rol de botón, etiqueta «Paso N, título: estado» (usando `stateNames`), `accessibilityState` con `expanded`, altura mínima de 44 px y `focusRing` al tener foco. Tocar un paso cerrado lo abre y cierra el anterior; tocar el abierto lo cierra. El contenedor deja de ser una sola imagen accesible (quitar `accessible`, el rol `img` y la etiqueta agrupada, porque ahora tiene hijos interactivos). El paso abierto se distingue además del color: borde de `C.ink` en el marcador.
- [ ] **Paso 2: apertura por defecto.** El paso inicial es el primero en `stopped` o `waiting`; si no hay, ninguno. En `src/belo/Rules.js`, `StepStrip` recibe `key={entry.status}` para que un cambio de estado recalcule el paso inicial.
- [ ] **Paso 3: detalle.** Bajo el titular, si hay paso abierto: «Paso N · título» en negrita, el estado en texto y el `detail`, con ancho de lectura máximo de 640 px como la Guía. Aparece con opacidad de 0 a 1 y desplazamiento vertical de 4 a 0 px en 180 ms con `Easing.out(Easing.cubic)`; sin animación cuando `AccessibilityInfo.isReduceMotionEnabled()` resuelve verdadero.
- [ ] **Paso 4: registro.** En `src/belo/Rules.js:121` el párrafo usa `describeDecision(entry, moneyText, { rules: false })`.
- [ ] **Paso 5: verificar en la app web con la cuenta ficticia** (`npm run web`), reproduciendo el caso del jurado: 500 USDC con mínimo de 100; un pago de 200 queda con el paso 3 abierto mostrando la razón, y uno de 130 con el paso 4 abierto mostrando la espera. Comprobar: tocar abre y cierra; Tab llega a cada paso con anillo visible y Enter lo abre; a 360 px de ancho la razón se ajusta sin desbordar y el título aparece en el detalle; aprobar el de 130 en la demo deja la entrada completada sin paso abierto; la consola no muestra errores ni advertencias nuevas; con reducir movimiento activo el detalle aparece sin animación.
- [ ] **Paso 6: pasada de `unslop`** sobre la tira y el detalle; corregir lo que encuentre en modo pulido y reportar los signos.
- [ ] **Paso 7: `npm test`, `npm run typecheck`, `npm run lint` y `npm run format:check`.** Todo en verde.
- [ ] **Paso 8: commit.** `feat(ui): open each safety step to see why a decision stopped there`
