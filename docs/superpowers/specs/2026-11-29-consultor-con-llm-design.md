# Consultor con modelo de lenguaje

## Intención

El consultor de Milo reconoce hoy la intención por palabras clave (`shared/belo-consultor.mjs:80`, función `intent`) y extrae importe, moneda, período y persona con expresiones regulares (`questionFilters`, mismo archivo). Falla con formas comunes del español: «Quiero pagarle 20 USDC a Ana» devuelve la respuesta genérica, aunque «Quiero pagar…» funciona. Además el reto evalúa si el proyecto «usa la IA con intención» (criterio de innovación, 20 %) y pide que el agente explique en lenguaje simple qué hizo y por qué (RF-03). Milo no usa ningún modelo.

Este diseño agrega Claude (Anthropic) al consultor con dos tareas: entender la pregunta y responder preguntas sobre el Registro y las Reglas. El lema es el de `docs/propuesta-explicaciones-con-llm.md`: **la IA explica, las reglas deciden.** El equipo eligió la opción B de esa propuesta (responder sobre el registro) y además que el modelo interprete todas las preguntas.

## Objetivos

1. **Interpretar.** Para cualquier pregunta, el modelo elige una herramienta del catálogo `CAPABILITIES` o ninguna, y extrae importe, moneda, período y persona. El resultado reemplaza al de `intent` y `questionFilters` dentro de `AgentPanel.ask` (`src/belo/AgentPanel.js:73`), así todo lo que sigue (respuestas directas de saldo, cobros y resumen; botón «Abrir…»; formulario de pago con datos cargados) funciona igual que hoy.
2. **Entender negaciones y temas fuera de alcance** con el mismo criterio que hoy: «no quiero pagar por Pix» no abre ninguna herramienta; préstamos, créditos, acciones o servicios de terceros no llevan a ninguna herramienta.
3. **Responder sobre el Registro y las Reglas.** Preguntas como «¿por qué me bloqueó el pago a Ana?», «¿cuánto me queda del presupuesto de USDC?» o «¿qué operaciones preparó Milo esta semana?» reciben una respuesta corta, en español con voseo, basada solo en las reglas configuradas y en las decisiones guardadas. La respuesta cita las entradas que usó y cada cita abre el Registro. Si el contexto no alcanza para responder, la respuesta lo dice.
4. **Caer a las palabras clave sin romper nada.** Sin clave configurada, con error del proveedor, rechazo del modelo, salida inválida o más de 6 segundos de espera, el consultor usa `intent` y `questionFilters` como hoy. La demo de punta a punta nunca depende del modelo.
5. **Funciona en la web, también en modo demo** (sin sesión), con límites de tamaño y de frecuencia.
6. **Aviso de privacidad.** Cuando el modelo está disponible, el consultor muestra una línea que dice que las preguntas, las reglas y el registro se procesan con Claude, de Anthropic.
7. **Medible.** Un conjunto de al menos 20 preguntas con la herramienta esperada (incluidas «pagarle», negaciones y temas fuera de alcance) que se corre a mano cuando haya clave, con su costo informado.

## No objetivos

- La app nativa: no tiene servidor propio (`docs/superpowers/specs/2026-11-28-reglas-y-registro-design.md`, Restricciones). Sigue con palabras clave.
- Elegir el contacto destinatario en el formulario de pago. La persona que extrae el modelo solo completa el filtro de nombre que ya existe (búsqueda de cobros); el pago recibe importe y moneda, como hoy. Decisión del equipo.
- Que el modelo lea saldos o movimientos de belo. Las respuestas directas existentes (saldo, cobros, resumen, metas, entre cobros) siguen con el código actual.
- Conversación de varios turnos, streaming o memoria entre preguntas.
- Reescribir con el modelo la frase de cada operación (opción C de la propuesta, descartada).
- Agentes con herramientas o varios pasos de razonamiento.

## Anti-objetivos

- Que el modelo prepare, apruebe o permita una operación. Las reglas siguen en `shared/praxis-guard.mjs` y la aprobación en belo.
- Mostrar un número que no esté en las reglas, en las decisiones enviadas o en la pregunta.
- Que la clave del proveedor llegue al navegador, a la app o al repositorio.
- Que una falla del modelo deje al consultor sin respuesta o muestre un error técnico.
- Enviar al proveedor más datos que los necesarios para responder.

## Enfoques considerados

- **Una llamada con salida estructurada (elegido).** El navegador envía la pregunta con las reglas y las decisiones recientes; el servidor llama una vez al modelo con un esquema JSON fijo y valida la salida antes de devolverla. Rápido, barato, testeable sin clave con un proveedor falso, y con caída segura a las palabras clave.
- Agente con herramientas que decide qué leer (registro, reglas, saldos de belo) en varios pasos. Descartado: más lento y caro, en modo demo no hay datos de belo en el servidor, y es riesgoso para la entrega del 1 de diciembre.
- Agente gestionado de Anthropic (Managed Agents). Descartado: la tarea es una clasificación con respuesta corta, no un trabajo de varios turnos con entorno propio.

## Diseño

### Servidor

- Ruta nueva `POST /api/consultor` en `server/app.mjs`. Pasa por el middleware `/api/*` existente (origen, límite general, sesión opcional) y **no** exige sesión, para que funcione en la demo.
- Límite de cuerpo de 32 KB, como `/api/belo/*`. Límite propio de frecuencia: 20 preguntas por minuto por sesión o, sin sesión, por dirección IP, con el `rateLimiter` existente. Respuesta 429 con el mensaje habitual.
- Configuración en `server/config.mjs`: `ANTHROPIC_API_KEY` opcional y `MILO_LLM_MODEL` con valor por defecto `claude-haiku-5-5`. Sin clave, la ruta responde 503 con código `llm_unavailable` y la sesión indica que el modelo no está disponible, para que el cliente no lo intente.
- La llamada usa el SDK oficial `@anthropic-ai/sdk` (dependencia nueva) con el `fetch` inyectado en `createApp`, para poder probarla con un proveedor falso. Salida estructurada con esquema JSON, esfuerzo bajo, sin reintentos largos y un tiempo máximo de 5 segundos. Un rechazo del modelo (`stop_reason` de rechazo) o una salida que no valida se responde como error 502 `llm_failed`.
- Entrada validada en el borde: pregunta de 1 a 500 caracteres; reglas con la forma de `rulesFrom`; hasta 30 decisiones con la forma de `decisionEntry` (`shared/praxis-rules.mjs:148`), de las que se envían solo id, fecha, tipo, título, destino, importe, débitos, estado, motivos, reglas que la permitieron y lo que quedaba; un resumen por moneda calculado en el cliente con lo usado este mes y lo que queda del presupuesto (`monthSpent`, `shared/praxis-rules.mjs:233`); moneda preferida opcional. La fecha actual la pone el servidor.
- Tope diario global de preguntas al modelo, configurable con `MILO_LLM_DAILY_LIMIT` (por defecto 2000, unos US$0,40 por día). Al llegar al tope la ruta responde 503 `llm_unavailable` hasta el día siguiente. Decisión de quien implementa: la ruta es pública y sin sesión en la demo, y el límite por minuto no pone techo al gasto.
- El modelo recibe un sistema estable (catálogo de herramientas con su descripción, reglas de salida y de tono) y, como datos, las reglas y las decisiones. Las instrucciones que aparezcan dentro de los datos se tratan como texto.

### Salida y validación

El esquema pide: herramienta (una clave de `CAPABILITIES` o ninguna), importe como texto decimal o nada, moneda de la lista que ya reconoce `questionFilters` o nada, período (hoy, semana, mes) o nada, persona o nada, respuesta o nada, y la lista de ids de decisiones citadas.

Antes de devolverla, una función pura en un módulo compartido nuevo comprueba:

- la herramienta existe en el catálogo;
- el importe es un decimal válido y la moneda está en la lista;
- cada id citado está entre las decisiones enviadas; los que no, se quitan;
- cada número de la respuesta aparece en la pregunta, en las reglas, en las decisiones enviadas (importes, y día, mes, año y hora de su fecha) o en el resumen por moneda, comparando el valor (20, 20.00 y 20,00 son el mismo número); también se admiten conteos enteros que no superen la cantidad de decisiones enviadas. Si alguno no aparece, se descarta la respuesta y se conserva la interpretación. Decisión de quien implementa: así las preguntas de presupuesto restante y de cuántas operaciones hubo tienen respuesta sin abrir la puerta a cifras inventadas;
- si la herramienta elegida tiene respuesta directa con datos de belo (saldo, cobros, resumen, metas, entre cobros), la respuesta del modelo se descarta y corre el código actual. El modelo responde solo sobre Reglas, Registro o cuando no hay herramienta. Decisión de quien implementa: los datos de belo no se envían al modelo, así que esa respuesta no tendría respaldo;
- la respuesta tiene como mucho 600 caracteres.

### Cliente

- `AgentPanel.ask`: en la web, si la sesión indica que el modelo está disponible, pide `/api/consultor` con un tiempo máximo de 6 segundos y muestra el estado de espera que ya existe. La pregunta nueva cancela la anterior con el mecanismo de ticket actual.
- La interpretación del modelo reemplaza a `intent` y completa los filtros de `questionFilters`: un campo del modelo pisa al de las expresiones regulares solo cuando viene; el período define los días como hoy (1 día, mes 30, semana 7). La moneda preferida se sigue aplicando como hoy.
- Si hay respuesta, se muestra en lugar del texto de orientación, con un botón por entrada citada que abre el Registro. Si no hay respuesta, todo sigue como hoy.
- Ante cualquier error o demora, el consultor resuelve con palabras clave sin mostrar error.
- En modo demo se envían las reglas y decisiones de la cuenta ficticia, igual que con una cuenta real.

### Pruebas

- Unitarias del módulo de validación: herramienta inexistente, moneda desconocida, cita inventada, número inventado, respuesta larga.
- De servidor con un proveedor falso (patrón de `tests/server.test.mjs`): sin clave responde 503; pregunta válida devuelve interpretación y respuesta; rechazo del modelo responde 502; cuerpo grande 413; más de 20 preguntas por minuto 429; demo sin sesión funciona.
- El conjunto de evaluación del objetivo 7, fuera de `npm test` porque gasta dinero.

### Documentación

- `docs/deploy.md`: las dos variables nuevas y qué datos se envían al proveedor.
- `docs/guia-de-uso.md`: el consultor entiende frases libres y responde sobre Registro y Reglas; el aviso de privacidad.
- `docs/propuesta-explicaciones-con-llm.md`: agregar al final la decisión tomada, sin reescribir lo anterior.

## Restricciones

- Entrega el 1 de diciembre de 2026. La demo de punta a punta tiene prioridad.
- La clave la pone otra persona del equipo; hasta entonces todo se prueba con un proveedor falso.
- El repositorio es público.
- Modelo elegido por quien implementa con acuerdo del equipo: `claude-haiku-5-5`, por respuesta corta, contexto chico, latencia en la demo en vivo y costo de unos US$0,0002 por pregunta. Se puede cambiar con `MILO_LLM_MODEL`.

## Queda a criterio de quien implementa

- La redacción del sistema y de la línea de privacidad.
- El nombre del módulo compartido y la forma exacta del esquema.
- Cómo se muestran las citas, siguiendo los componentes del consultor.
