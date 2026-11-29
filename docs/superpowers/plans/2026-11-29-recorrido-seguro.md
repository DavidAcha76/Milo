# Recorrido seguro — plan de implementación

> **Para quien ejecuta:** SUB-SKILL REQUERIDA: superpowers:subagent-driven-development (recomendada) o superpowers:executing-plans, tarea por tarea. Los pasos usan casillas (`- [ ]`). Antes de la tarea 2 (interfaz) cargar la skill `rodrigo-frontend`.

**Objetivo:** que la Guía explique los cinco pasos por los que pasa toda operación y que cada entrada del registro de decisiones muestre en cuál se detuvo, espera o terminó.

**Arquitectura:** los pasos (nombre, garantía, qué frena) y la correspondencia entre una decisión guardada y su recorrido son datos y funciones puras en `shared/praxis-rules.mjs`, junto a `describeDecision`. Un componente nuevo en `src/belo/SafetySteps.js` los dibuja de dos formas: la lista vertical de la Guía y la tira compacta del registro.

**Stack:** React Native 0.88 + Expo 58, módulos `.mjs` compartidos, pruebas con `node --test tests/*.test.mjs` (`node:test` + `node:assert/strict`).

**Spec:** `docs/superpowers/specs/2026-11-29-recorrido-seguro-design.md`

## Restricciones globales

- Sin cambios en el servidor, en la base ni en el formato guardado de las decisiones; sin dependencias nuevas.
- Cada frase de la interfaz corresponde a una comprobación real y es cierta en web y en la app nativa.
- El estado nunca se comunica solo por color: cada tira lleva un titular en texto y una etiqueta accesible.
- Nada de candados, escudos, insignias ni gradientes. Colores y componentes de `src/ui.js` y `src/belo/components.js`.
- Textos en español rioplatense con voseo. Commits en inglés, sin trailers.
- Este documento no lleva código: las pruebas se describen con sus valores exactos.

## Foco de revisión

1. **Decisión vieja sin campos opcionales.** Una entrada guardada antes de esta función, sin `allowedBy`, `left` ni `leftSettled`, produce cinco pasos válidos sin notas vacías raras ni errores. Prueba en la tarea 1.
2. **Bloqueada sin razones.** Una entrada `blocked` con `reasons` vacío muestra una nota genérica en el paso 3, no una cadena vacía. Prueba en la tarea 1.
3. **Estado desconocido.** Un estado fuera de los cinco conocidos (no debería pasar el filtro de `decisionsFrom`, pero el componente no puede romperse) devuelve los cinco pasos `pending`. Prueba en la tarea 1.
4. **Razón larga en pantalla angosta.** Una razón de dos o tres oraciones en un teléfono de 360 px se ajusta en varias líneas sin desbordar la tarjeta. Comprobación visual en la tarea 3.
5. **Lector de pantalla.** La tira se lee como una sola etiqueta con el titular y el estado de cada paso, no como cinco números sueltos. Comprobación en la tarea 3.

---

### Tarea 1: pasos y recorrido de cada decisión

**Archivos:**
- Modificar: `shared/praxis-rules.mjs` (agregar después de `describeDecision`, línea 279 en adelante)
- Prueba: `tests/praxis-rules.test.mjs`

**Interfaces:**
- Produce: `SAFETY_STEPS`, arreglo congelado de cinco objetos `{ id, title, guarantee, stops }`, con `id` en este orden: `catalog`, `quote`, `rules`, `approval`, `result`.
- Produce: `decisionSteps(entry, money = plainMoney)` → arreglo de cinco `{ id, title, state, note }`, `state` ∈ `passed` | `stopped` | `waiting` | `pending`, `note` cadena (vacía si no hay nada que decir). `money(amount, currency)` igual que en `describeDecision`.
- Produce: `stepsHeadline(steps)` → cadena.

Textos exactos de `SAFETY_STEPS`:

| id | title | guarantee | stops |
|---|---|---|---|
| catalog | Solo lo permitido | Praxis solo usa las herramientas de belo que el consultor necesita y los permisos que diste al conectar. Tu acceso a belo queda guardado cifrado: en el servidor en la web y en el almacenamiento seguro del teléfono en la app. | Frena acciones fuera del catálogo, como pools, créditos o inversiones de terceros, y cualquier operación si solo diste permiso de consulta. |
| quote | Cotización de belo | Cada operación parte de una cotización que calcula belo, con destinatario, débitos, comisiones y vencimiento. | Frena cotizaciones vencidas o que Praxis no preparó, y un segundo pedido sobre la misma cotización. |
| rules | Tus reglas | Praxis comprueba que la operación esté habilitada, el tope por operación, el presupuesto del mes y el mínimo a conservar, y reserva el importe en el mismo paso. | Frena cualquier operación que rompa una regla, aunque lleguen dos a la vez. |
| approval | Tu aprobación en belo | Praxis solo solicita la operación. El dinero se mueve cuando vos la aprobás en belo. | Frena que una operación se ejecute sin tu aprobación. |
| result | Resultado | belo informa cómo terminó y Praxis lee tu saldo real. Todo queda en el registro de decisiones, también lo bloqueado. | Frena que una operación desaparezca sin explicación. |

Correspondencia (estado de los pasos 1 a 5, y nota del paso que la lleva; los demás con nota vacía):

| `entry.status` | Estados | Nota |
|---|---|---|
| `blocked` | passed, passed, stopped, pending, pending | paso 3: `reasons` unidas con espacio; si está vacío, «Praxis la bloqueó por tus reglas.» |
| `requested` | passed, passed, passed, waiting, pending | paso 3: «Permitida por: » + `allowedBy` unidas con «, » + «.» solo si `allowedBy` es arreglo no vacío; paso 4: «Esperando que la apruebes en belo.» |
| `failed` | passed, passed, passed, stopped, pending | paso 4: «belo la rechazó o no la completó.» |
| `expired` | passed, passed, passed, stopped, pending | paso 4: «La aprobación venció.» |
| `success` | passed ×5 | paso 5: si `leftSettled` y `left` es arreglo, «Saldo real después: » + cada fila con `money(amount, currency)` unidas con « · » + «.»; si no, «belo la completó.» |
| cualquier otro | pending ×5 | ninguna |

`stepsHeadline`: primer paso `stopped` → «Detenida en el paso N · título»; si no, primer `waiting` → «Esperando en el paso N · título»; si los cinco son `passed` → «Pasó los 5 pasos»; si no, «Sin recorrido registrado».

- [ ] **Paso 1: escribir las pruebas que fallan** en `tests/praxis-rules.test.mjs`, importando las tres exportaciones nuevas:
  - «SAFETY_STEPS tiene los cinco pasos en orden»: los `id` son exactamente `['catalog','quote','rules','approval','result']` y cada uno tiene `title`, `guarantee` y `stops` no vacíos.
  - «recorrido de una operación bloqueada»: entrada `blocked` con `reasons: ['Te quedan 100 USDC del presupuesto del mes y esta operación debita 200 USDC.']` → estados `passed, passed, stopped, pending, pending`, nota del paso 3 igual a esa razón, titular «Detenida en el paso 3 · Tus reglas».
  - «bloqueada sin razones usa una nota genérica»: `reasons: []` → nota del paso 3 «Praxis la bloqueó por tus reglas.»
  - «recorrido de una aprobación solicitada»: `requested` con `allowedBy: ['operación habilitada', 'presupuesto del mes (te quedan 20 USDC)']` → paso 3 `passed` con nota «Permitida por: operación habilitada, presupuesto del mes (te quedan 20 USDC).», paso 4 `waiting`, titular «Esperando en el paso 4 · Tu aprobación en belo».
  - «rechazada y vencida se detienen en la aprobación»: `failed` y `expired` → paso 4 `stopped` con sus notas exactas.
  - «completada con saldo leído»: `success`, `leftSettled: true`, `left: [{ currency: 'USDC', amount: '300' }]` → cinco `passed`, nota del paso 5 «Saldo real después: 300 USDC.», titular «Pasó los 5 pasos».
  - «decisión vieja sin campos opcionales»: `success` sin `left` ni `allowedBy` → nota del paso 5 «belo la completó.»; `requested` sin `allowedBy` → nota del paso 3 vacía.
  - «estado desconocido no rompe»: `status: 'raro'` → cinco `pending`, titular «Sin recorrido registrado».
- [ ] **Paso 2: correr y ver que fallan.** `node --test tests/praxis-rules.test.mjs` → FAIL porque las exportaciones no existen.
- [ ] **Paso 3: implementar** `SAFETY_STEPS` (con `Object.freeze`), `decisionSteps` y `stepsHeadline` en `shared/praxis-rules.mjs` según las tablas de arriba, reutilizando `plainMoney` del mismo archivo.
- [ ] **Paso 4: correr y ver que pasan.** `npm test` → todas pasan, sin fallos nuevos.
- [ ] **Paso 5: commit.** `git add shared/praxis-rules.mjs tests/praxis-rules.test.mjs` y `git commit -m "feat(rules): map each decision to the five safety steps"`

### Tarea 2: componente de pasos, Guía y registro

**Archivos:**
- Crear: `src/belo/SafetySteps.js`
- Modificar: `src/belo/Rules.js:107-125` (`DecisionLog`)
- Modificar: `src/BeloWorkspace.js:578` (pasar `desktop` a `DecisionLog`)
- Modificar: `src/GuidePage.tsx` (sección nueva)

**Interfaces:**
- Consume: `SAFETY_STEPS`, `decisionSteps`, `stepsHeadline` de la tarea 1; `moneyText` de `src/belo/MovementViews.js`; `C`, `T`, `card` de `src/ui.js`.
- Produce: `SafetyGuide({ desktop })` y `StepStrip({ entry, desktop })`, exportaciones con nombre de `src/belo/SafetySteps.js`.
- Cambia: `DecisionLog({ decisions, desktop = false })`.

- [ ] **Paso 1: `StepStrip`.** Fila de cinco marcadores numerados unidos por una línea fina; debajo, el titular de `stepsHeadline` en negrita y la nota del paso detenido o en espera (o del paso 5 si pasó todo). Estados: `passed` con fondo `C.mintSoft` y número en `C.green`; `stopped` con borde `C.danger`; `waiting` con borde `C.green` sin relleno; `pending` con borde `C.line` y número en `C.faint`. Tramo de línea en `C.green` entre dos pasos `passed`, si no `C.line`. Con `desktop`, el título de cada paso aparece bajo su marcador; en el teléfono solo los números. El contenedor lleva `accessible` y `accessibilityLabel` = titular + «. » + cada paso como «Paso N, título: pasado | detenido | esperando | no alcanzado» unidos con «. ». Medidas en múltiplos de 4.
- [ ] **Paso 2: `SafetyGuide`.** Encabezado «Cómo te protege Praxis» (`accessibilityRole="header"`), una línea de introducción «Toda operación pasa por estos cinco pasos. En el registro de decisiones ves en cuál se detuvo cada una.», y los cinco pasos verticales: marcador numerado como en la Guía actual (`styles.number` de `src/GuidePage.tsx`), título en negrita, `guarantee` en `C.muted` y `stops` en `C.faint`. Ancho de texto máximo ~70 caracteres en escritorio.
- [ ] **Paso 3: registro.** En `DecisionLog`, cada entrada muestra `StepStrip` entre el estado y la frase de `describeDecision`, que se mantiene. Pasar `desktop` desde `src/BeloWorkspace.js:578`.
- [ ] **Paso 4: Guía.** En `src/GuidePage.tsx`, insertar `SafetyGuide` después de `ScreenIntro` y antes de las tarjetas de recorridos.
- [ ] **Paso 5: chequeos.** `npm run typecheck && npm run lint && npm run format:check && npm test` → todo en 0.
- [ ] **Paso 6: commit.** `git add src/belo/SafetySteps.js src/belo/Rules.js src/BeloWorkspace.js src/GuidePage.tsx` y `git commit -m "feat(ui): show the safety steps in the guide and on each logged decision"`

### Tarea 3: verificación en la app y pasada visual

**Archivos:** los de la tarea 2, solo si la verificación encuentra algo.

- [ ] **Paso 1: levantar la web.** `npm run web` y abrir `http://localhost:8081` con la cuenta ficticia.
- [ ] **Paso 2: caso del jurado.** En Reglas, presupuesto del mes de 150 USDC. Preparar un pago de 200 USDC y confirmarlo: el registro muestra «Detenida en el paso 3 · Tus reglas» con la razón. Preparar uno de 130 USDC y confirmarlo: «Esperando en el paso 4 · Tu aprobación en belo».
- [ ] **Paso 3: capturas** a 360 px y a 1280 px de ancho de la Guía y del registro; comprobar que una razón larga se ajusta sin desbordar (foco de revisión 4) y que no hay errores en la consola.
- [ ] **Paso 4: lector de pantalla.** En la web, comprobar en el árbol de accesibilidad que la tira expone una sola etiqueta con titular y pasos (foco de revisión 5).
- [ ] **Paso 5: pasada `unslop`.** Cargar la skill `unslop`, auditar lo tocado con `references/signs.md` y corregir en modo pulido lo que encuentre.
- [ ] **Paso 6: commit** de los ajustes, si los hubo: `git commit -m "fix(ui): polish the safety steps after review"`
