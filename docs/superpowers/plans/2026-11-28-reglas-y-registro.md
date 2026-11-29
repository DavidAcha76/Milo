# Reglas, bloqueo y registro — plan de implementación

> **Para quien ejecuta:** SUB-SKILL REQUERIDA: superpowers:subagent-driven-development (recomendada) o superpowers:executing-plans, tarea por tarea. Los pasos usan casillas (`- [ ]`). Antes de las tareas 5 y 6 (interfaz) cargar la skill `rodrigo-frontend`.

**Objetivo:** que la persona configure qué operaciones y cuánto puede mover Praxis, que una operación que incumple no llegue a pedir aprobación en belo, y que cada decisión quede en un registro con una explicación simple.

**Arquitectura:** las reglas, la comprobación y el registro son funciones puras en `shared/praxis-rules.mjs`. Un envoltorio del cliente en `shared/praxis-guard.mjs` recuerda cada cotización, vuelve a comprobar antes de toda confirmación y escribe el registro; `src/BeloWorkspace.js` lo aplica una sola vez al cliente real o de demo, y guarda reglas y registro dentro de los ajustes por cuenta que ya persiste en AsyncStorage.

**Stack:** React Native 0.88 + Expo 58, módulos `.mjs` compartidos, pruebas con `node --test tests/*.test.mjs` (`node:test` + `node:assert/strict`).

**Spec:** `docs/superpowers/specs/2026-11-28-reglas-y-registro-design.md`

## Restricciones globales

- Importes siempre como cadenas decimales; comparar con `decimalMinor`/`fromMinor` de `shared/belo-finance.mjs`. Nunca `Number` ni `parseFloat` para decidir.
- Monedas comparadas con `currencyCode` de `shared/belo-finance.mjs`; débitos leídos con `amountParts`.
- Sin reglas configuradas no se restringe nada además de lo que ya restringe belo.
- Textos de interfaz en español rioplatense con voseo, como el resto de la app. Commits en inglés, sin trailers.
- Sin dependencias nuevas. Este documento no lleva código: las pruebas se describen con sus valores exactos.

## Foco de revisión

1. **Confirmación sin cotización conocida.** Tras recargar, `OperationStatus` llama `confirm_*` con `waitForApproval: true` para una cotización que el envoltorio no vio. Esas llamadas de seguimiento deben pasar sin comprobar; solo la primera confirmación (sin `waitForApproval`) se comprueba, y si su cotización es desconocida se bloquea. Pruebas en la tarea 3.
2. **Saldo ilegible.** Si `get_balances` falla o no trae la moneda debitada y hay un mínimo configurado para ella, la confirmación se bloquea con un motivo claro; no se asume saldo cero ni infinito. Pruebas en las tareas 1 y 3.
3. **Importes con coma.** «100,5» en una regla se guarda como «100.5»; «abc» o «-3» se descartan y la interfaz lo marca. Pruebas en la tarea 1.
4. **Corte de mes.** Una entrada del mes anterior y las entradas fallidas, vencidas o bloqueadas no cuentan para el presupuesto. Pruebas en la tarea 2.
5. **Moneda con otra grafía.** Una regla para «usdc» aplica a un débito en «USDC». Prueba en la tarea 1.

---

### Tarea 1: Reglas y comprobación

**Archivos:**
- Crear: `shared/praxis-rules.mjs`
- Crear: `tests/praxis-rules.test.mjs`

**Interfaces:**
- Produce `rulesFrom(value) -> Rules`. Forma: `{ operations: { pix: boolean, transfer: boolean, swap: boolean }, limits: { [moneda]: { monthly: string, perOperation: string, keep: string } } }`. Cadena vacía = sin límite. Claves de moneda normalizadas con `currencyCode`. Valores normalizados con `plainAmount` (acepta coma; inválidos y no positivos quedan en cadena vacía). Sin argumento: las tres operaciones habilitadas y `limits` vacío.
- Produce `checkOperation({ rules, kind, debits, balances, spent = {}, reserved = {} }) -> { allowed: boolean, checked: string[], reasons: { rule, currency, max, message }[] }`.
  - `kind`: `'pix' | 'transfer' | 'swap'`. `debits`: el arreglo de la cotización. `balances`: filas de `get_balances` (leer código con `balanceCode` y monto con `balanceAmount` de `shared/praxis-plans.mjs`). `spent` y `reserved`: `{ [moneda]: string }`.
  - `rule`: `'operation' | 'perOperation' | 'monthly' | 'keep'`. `checked` lista las reglas evaluadas como `'operation'` y `'<regla>:<MONEDA>'` para cada límite configurado de cada moneda debitada.
  - `max`: importe máximo que cumpliría esa regla para esa moneda (tope; presupuesto menos gastado; saldo menos reservado menos mínimo), `'0'` si no queda margen, `null` si no se puede calcular.
  - Mensajes exactos (con `moneyText`-estilo «200 USDC», importes tal cual sin redondear):
    - operación: «Tus reglas no permiten pagos por Pix.» / «…transferencias.» / «…conversiones.»
    - tope: «El tope por operación es {tope} {MON} y esta operación debita {debito} {MON}.»
    - presupuesto: «Te quedan {resto} {MON} del presupuesto del mes y esta operación debita {debito} {MON}.»
    - mínimo: «Te quedarían {despues} {MON} disponibles y tu mínimo es {minimo} {MON}.»
    - saldo ilegible con mínimo: «No pude leer tu saldo en {MON} para comprobar tu mínimo.» (`max: null`)
    - cuando `max` no es nulo se agrega « Podés pagar hasta {max} {MON}.»

- [ ] **Paso 1: escribir las pruebas que fallan** en `tests/praxis-rules.test.mjs`:
  - `rulesFrom normaliza importes`: entrada `{limits:{usdc:{monthly:'300',perOperation:'200,5',keep:'abc'}}}` → `limits.USDC` es `{monthly:'300', perOperation:'200.5', keep:''}`; operaciones por defecto las tres en `true`.
  - `sin reglas todo pasa`: `checkOperation({rules:rulesFrom(), kind:'pix', debits:[{currency:'USDC',amount:'999'}], balances:[]})` → `allowed: true`, `reasons: []`.
  - `caso del jurado`: reglas `keep:'100'` en USDC, saldo `[{currency:'USDC',balance:'500'}]`, `reserved:{USDC:'270'}`. Débito 200 → `allowed:false`, una razón `rule:'keep'`, `max:'130'`, mensaje «Te quedarían 30 USDC disponibles y tu mínimo es 100 USDC. Podés pagar hasta 130 USDC.». Débito 130 → `allowed:true`.
  - `tope por operación`: `perOperation:'200'`, débito 250 → razón `perOperation`, `max:'200'`.
  - `presupuesto agotado`: `monthly:'300'`, `spent:{USDC:'250'}`, débito 80 → razón `monthly`, `max:'50'`; débito 50 → permitido.
  - `operación deshabilitada`: `operations.swap:false`, `kind:'swap'` → razón `operation`, mensaje «Tus reglas no permiten conversiones.», `max:null`.
  - `moneda sin regla`: límites solo en USDC, débito en BRL de 10000 → permitido.
  - `grafía de moneda`: regla creada con `usdc`, débito `{currency:'USDC'}` → la regla aplica.
  - `saldo ilegible`: `keep:'100'` en USDC, `balances:[]`, débito 10 → bloqueado con el mensaje de saldo ilegible.
  - `checked` del caso del jurado contiene `'operation'` y `'keep:USDC'`.
- [ ] **Paso 2:** `npm test` → fallan por módulo inexistente.
- [ ] **Paso 3:** implementar `rulesFrom` y `checkOperation` en `shared/praxis-rules.mjs`. Sumar débitos por moneda antes de comparar (una cotización puede traer varios débitos de la misma moneda).
- [ ] **Paso 4:** `npm test` → todo pasa, incluidas las pruebas existentes.
- [ ] **Paso 5:** commit `feat(rules): add spending rules and operation check`.

### Tarea 2: Registro de decisiones

**Archivos:**
- Modificar: `shared/praxis-rules.mjs`
- Modificar: `tests/praxis-rules.test.mjs`

**Interfaces:**
- Consume: `checkOperation` de la tarea 1.
- Produce `decisionEntry(quote, verdict, status, now = new Date()) -> Decision`. `quote` tiene la forma de `quoteFrom` (`shared/belo-consultor.mjs:147`). Forma: `{ id, at, kind, title, destination, debits, checked, reasons, status }`. `id = quote.id`; `at` ISO; `destination = quote.args.address ?? quote.args.pairCode ?? ''`; `debits` normalizados a `{currency, amount}`; `reasons` son solo los mensajes; `status` uno de `'blocked' | 'requested' | 'success' | 'failed' | 'expired'`.
- Produce `decisionStatus(beloStatus) -> status`: `success → 'success'`, `failed` y `rejected → 'failed'`, `expired → 'expired'`, cualquier otro valor → `'requested'`.
- Produce `recordDecision(list, entry) -> Decision[]`: reemplaza la entrada con el mismo `id` o la agrega al principio; conserva como máximo 200 (decisión propia).
- Produce `updateDecision(list, id, beloStatus) -> Decision[]`: cambia solo `status` de esa entrada; devuelve la misma referencia si no existe o si el estado no cambió (evita escrituras inútiles). Una entrada `'blocked'` nunca cambia.
- Produce `decisionsFrom(value) -> Decision[]`: descarta todo lo que no sea arreglo o entrada con `id` y `status` válidos.
- Produce `monthSpent(list, now = new Date()) -> { [moneda]: string }`: suma débitos de entradas `'requested'` y `'success'` cuyo `at` cae en el mismo año y mes local que `now`.
- Produce `describeDecision(entry) -> string`. Frases exactas por estado (título = `entry.title`, importes = débitos unidos con « + »):
  - blocked: «Praxis bloqueó {kindText} a {title} por {importes}. {reasons unidas por espacio}»
  - requested: «Solicitaste aprobación en belo para {kindText} a {title} por {importes}. Reglas comprobadas: {lista}.»
  - success: «belo completó {kindText} a {title} por {importes}.»
  - failed: «belo rechazó o no completó {kindText} a {title} por {importes}.»
  - expired: «La aprobación de {kindText} a {title} por {importes} venció.»
  - `kindText`: pix «el Pix», transfer «la transferencia», swap «la conversión». Lista de reglas: `operation` «operación habilitada», `perOperation` «tope por operación», `monthly` «presupuesto del mes», `keep` «mínimo a conservar», sin repetir, unidas por «, »; si no hubo límites, «solo operación habilitada».

- [ ] **Paso 1: pruebas que fallan:**
  - `recordDecision reemplaza por id`: dos entradas con `id:'q1'` → una sola, la última.
  - `recordDecision conserva 200`: 205 entradas distintas → largo 200 y la primera es la más reciente.
  - `updateDecision no toca bloqueadas`: entrada `blocked` con `updateDecision(list,'q1','success')` → sigue `blocked` y devuelve la misma referencia.
  - `decisionStatus mapea estados`: `rejected → 'failed'`, `awaiting_approval → 'requested'`.
  - `monthSpent respeta el mes y el estado`: con `now = new Date(2026,10,28)`: `requested` 100 USDC del 2026-11-03, `success` 50 USDC del 2026-11-20, `failed` 70 USDC de noviembre, `blocked` 40 USDC de noviembre, `success` 90 USDC del 2026-10-31 → `{USDC:'150'}`.
  - `describeDecision bloqueada`: Pix a «Ana» por 200 USDC con la razón del caso del jurado → «Praxis bloqueó el Pix a Ana por 200 USDC. Te quedarían 30 USDC disponibles y tu mínimo es 100 USDC. Podés pagar hasta 130 USDC.»
  - `describeDecision solicitada`: `checked:['operation','keep:USDC']` → termina en «Reglas comprobadas: operación habilitada, mínimo a conservar.»
  - `decisionsFrom descarta basura`: `decisionsFrom({})` → `[]`; un arreglo con `null` y `{id:'a',status:'nope'}` → `[]`.
- [ ] **Paso 2:** `npm test` → fallan.
- [ ] **Paso 3:** implementar las funciones en `shared/praxis-rules.mjs`.
- [ ] **Paso 4:** `npm test` → pasa.
- [ ] **Paso 5:** commit `feat(rules): add decision log helpers`.

### Tarea 3: Envoltorio del cliente

**Archivos:**
- Crear: `shared/praxis-guard.mjs`
- Crear: `tests/praxis-guard.test.mjs`
- Modificar: `shared/belo-consultor.mjs:147-157` (`quoteFrom`)
- Modificar: `src/belo/Payments.js:116-118`

**Interfaces:**
- Consume: tareas 1 y 2; `quoteFrom` y `unwrap` de `shared/belo-consultor.mjs`; `rows` para leer saldos como hace `src/BeloWorkspace.js:243`.
- Cambio en `quoteFrom`: para `kind === 'swap'` sin débitos y con `data.quoteAmount` válido, devolver `debits: [{currency: args.quoteCurrency, amount: data.quoteAmount}]`. Borrar el mismo arreglo de `src/belo/Payments.js:116-118`. Agregar a `tests/belo-consultor.test.mjs` la prueba `quoteFrom completa el débito de una conversión`.
- Produce `guardClient(client, store) -> client`. Devuelve `{ ...client, call, check }`, conservando `live`, `scopes`, `session` y `close`.
  - `store`: `{ read: () => Promise<{ rules, decisions }>, write: (update: (decisions) => decisions) => Promise<void> }`.
  - `call(name, args)`:
    - `preview_transfer`, `preview_pix_payout`, `preview_swap`: llama al cliente, arma la cotización con `quoteFrom(result, kind, args, título)` (título: `data.recipientName` o `args.address` o `args.pairCode`) y la guarda en memoria por `id`. Si `quoteFrom` lanza, se devuelve el resultado igual (Payments ya informa el error).
    - `confirm_*` con `waitForApproval`: pasa directo; después llama `updateDecision` con el estado devuelto.
    - `confirm_*` sin `waitForApproval`: si la cotización es desconocida, lanza «Praxis no reconoce esta cotización. Cotizá de nuevo.» sin llamar a belo. Si no, lee `store`, consulta `get_balances` en el cliente envuelto (si falla, propaga el error y no confirma), ejecuta `checkOperation` con `spent = monthSpent(decisions)` y el `reserved` recordado para esa cotización. Bloqueada: escribe `decisionEntry(...,'blocked')` y lanza `Error` con los mensajes unidos por espacio. Permitida: llama a belo, escribe `decisionEntry(...,'requested')` y luego `updateDecision` con el estado devuelto.
    - `get_transaction`: pasa directo; si el resultado trae `status`, llama `updateDecision(list, args.transactionId, status)`.
    - Cualquier otra herramienta: pasa directo.
  - `check(quote, { balances, reserved = {} }) -> Promise<verdict>`: guarda `reserved` para `quote.id`, lee `store` y devuelve `checkOperation(...)`. Si está bloqueada, escribe la entrada `'blocked'`.

- [ ] **Paso 1: pruebas que fallan** con un cliente falso en memoria (saldo USDC 500; `preview_pix_payout` devuelve `{data:{id:'q1', brlAmount:'648', recipientName:'Ana', expiresAt:<dentro de 10 min>, debits:[{currency:'USDC', amount:'200'}]}}`; `confirm_pix_payout` devuelve `{data:{status:'awaiting_approval'}}` y cuenta sus llamadas) y un `store` en memoria:
  - `bloquea el caso del jurado`: reglas `keep:'100'`; `check(quote,{balances, reserved:{USDC:'270'}})` → `allowed:false`; luego `call('confirm_pix_payout',{transactionId:'q1'})` rechaza con un mensaje que contiene «Podés pagar hasta 130 USDC.»; el cliente falso recibió 0 confirmaciones; el registro tiene una entrada `blocked`.
  - `permite y registra`: sin reglas, cotizar y confirmar → 1 confirmación y una entrada `requested`.
  - `cotización desconocida`: confirmar `q9` sin cotizar → rechaza «Praxis no reconoce esta cotización. Cotizá de nuevo.» y 0 confirmaciones.
  - `seguimiento sin comprobar`: confirmar `q9` con `waitForApproval:true` → llega al cliente falso.
  - `saldo que falla`: `get_balances` lanza → la confirmación rechaza y hay 0 confirmaciones.
  - `get_transaction actualiza`: tras una confirmación permitida, `get_transaction` con `status:'success'` → la entrada pasa a `success`.
  - `presupuesto entre operaciones`: `monthly:'300'`; confirmar 200 permitido; una segunda cotización de 200 se bloquea por presupuesto con `max:'100'`.
  - `conserva propiedades`: `guardClient({live:true, scopes:['a'], call}, store).live === true` y `scopes` igual.
- [ ] **Paso 2:** `npm test` → fallan.
- [ ] **Paso 3:** implementar `guardClient` en `shared/praxis-guard.mjs` y el cambio de `quoteFrom` con su prueba.
- [ ] **Paso 4:** `npm test` → pasa todo.
- [ ] **Paso 5:** commit `feat(rules): guard confirmations in the belo client`.

### Tarea 4: Conectar con la app y bloquear en el pago

**Archivos:**
- Modificar: `src/BeloWorkspace.js` (`initialSettings` línea 26, restauración línea 136, firma línea 42, uso de `client`)
- Modificar: `src/belo/Payments.js` (`prepare` líneas 113-127, botón línea 223)

**Interfaces:**
- Consume: `guardClient`, `rulesFrom`, `decisionsFrom` de las tareas 1-3.
- Produce para la tarea 5: `settings.rules` (Rules) y `settings.decisions` (Decision[]) en el estado de `BeloWorkspace`, y una función `saveRules(rules)` dentro de `BeloWorkspace` que persiste con `persist`.

- [ ] **Paso 1:** en `BeloWorkspace`, recibir la prop como `client: baseClient` y crear `client` con `useMemo(() => guardClient(baseClient, store), [baseClient])`. `store.read` espera `accountRestore.current` y devuelve `settingsRef.current`; `store.write(update)` llama `persist((s) => ({ ...s, decisions: update(s.decisions) }))`. Agregar `rules: rulesFrom()` y `decisions: []` a `initialSettings`, y en la restauración normalizar con `rulesFrom(stored.rules)` y `decisionsFrom(stored.decisions)`.
- [ ] **Paso 2:** en `Payment.prepare`, después de `setImpact`, ejecutar `await client.check(next, { balances, reserved: protectedAmounts })` y guardar el resultado en un estado `verdict` (limpiarlo al volver a cotizar). `protectedAmounts` ya suma el importe a conservar del borrador y los compromisos del plan; el mínimo de las reglas se aplica encima, dentro de `checkOperation`.
- [ ] **Paso 3:** mostrar cada `verdict.reasons[i].message` en una `Note` con color `C.danger`, y deshabilitar el botón de `src/belo/Payments.js:223` también cuando `verdict && !verdict.allowed`. Si `send` falla por el envoltorio, el error ya se muestra por `run`.
- [ ] **Paso 4:** `npm test` y `npm run typecheck` → pasan.
- [ ] **Paso 5:** `npm run web`, entrar en modo de ejemplo y pagar sin reglas: la operación se completa como antes (no hay regresión).
- [ ] **Paso 6:** commit `feat(rules): block payments that break the rules`.

### Tarea 5: Pestañas «Reglas» y «Registro»

**Archivos:**
- Crear: `src/belo/Rules.js`
- Modificar: `shared/belo-consultor.mjs` (`CAPABILITIES` línea 4, `intent` línea 23)
- Modificar: `src/BeloWorkspace.js` (`planTabs` línea 29, respuestas por intención líneas 260-275, render de pestañas)
- Modificar: `tests/belo-consultor.test.mjs`

**Interfaces:**
- Consume: `settings.rules`, `settings.decisions`, `saveRules` de la tarea 4; `monthSpent`, `describeDecision`, `rulesFrom` de las tareas 1-2; `Panel`, `Entry`, `Choices`, `Note` de `src/belo/components.js`; `Button`, `T` de `src/ui.js`.
- Produce `RulesPanel({ rules, decisions, onSave })` y `DecisionLog({ decisions })` en `src/belo/Rules.js`.

- [ ] **Paso 1: pruebas que fallan** en `tests/belo-consultor.test.mjs`: `intent('Quiero poner un límite de gasto')` → `'rules'`; `intent('¿Qué decidió Praxis? Mostrame el registro')` → `'log'`.
- [ ] **Paso 2:** agregar `rules: { title:'Reglas', prompt:'Quiero poner límites a mis pagos', tools:[] }` y `log: { title:'Registro', prompt:'¿Qué operaciones decidió Praxis?', tools:[] }` a `CAPABILITIES`, y en `intent` (antes de la regla de `pay`) `\b(regla[s]?|limite[s]?|presupuesto|tope[s]?|minimo)\b → 'rules'` y `\b(registro|auditoria|decisiones|decidio)\b → 'log'`. `npm test` → pasa.
- [ ] **Paso 3:** `RulesPanel`: tres botones de operación habilitada (Pix, Transferencia, Conversión), una lista de monedas con sus tres campos (presupuesto del mes, tope por operación, mínimo a conservar) y un campo para agregar otra moneda. Junto a cada moneda con presupuesto, «Usado este mes: {gastado} de {presupuesto} {MON}». Un importe inválido se marca bajo su campo y bloquea «Guardar reglas», con la misma validación de `src/belo/IncomePlans.js:21`. Guardar llama `onSave(rulesFrom(borrador))`.
- [ ] **Paso 4:** `DecisionLog`: entradas de la más reciente a la más antigua; cada una muestra fecha corta, estado y `describeDecision(entry)`. Vacío: «Todavía no hay decisiones registradas.»
- [ ] **Paso 5:** agregar `'rules'` y `'log'` a `planTabs`, las respuestas del consultor («Podés elegir qué operaciones habilitar y fijar presupuesto, tope y mínimo por moneda.» y «Cada operación que Praxis comprueba queda acá con su explicación.») y el render de ambas pestañas.
- [ ] **Paso 6:** `npm test`, `npm run typecheck`, `npm run web`: crear una regla, recargar la página y verificar que sigue guardada en modo ejemplo.
- [ ] **Paso 7:** commit `feat(rules): add rules and decision log tabs`.

### Tarea 6: Recorrido de demo y documentación

**Archivos:**
- Modificar: `README.md` (nueva sección «Reglas y registro» después de «Probar en el navegador»)
- Modificar: `docs/consultor-belo.md` (una línea que nombre `shared/praxis-rules.mjs` y `shared/praxis-guard.mjs`)

- [ ] **Paso 1:** en `npm run web`, modo ejemplo, con Playwright: configurar mínimo de 100 en USDC, cotizar un pago que lo rompa y comprobar que el botón queda deshabilitado con el motivo y el máximo; bajar el importe al máximo indicado, aprobar y comprobar el estado completado. Ambas decisiones aparecen en «Registro». Consola sin errores ni advertencias nuevas.
- [ ] **Paso 2:** README: cómo configurar las reglas, qué se bloquea, dónde ver el registro, y el límite honesto: «Praxis comprueba las reglas en la app antes de pedir la aprobación, y belo exige la aprobación de la persona. La comprobación en un servidor propio queda como paso siguiente.»
- [ ] **Paso 3:** commit `docs: explain spending rules and decision log`.
