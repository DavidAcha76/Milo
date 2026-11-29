# Propuesta: un modelo de lenguaje en las explicaciones de Praxis

**Estado al 29 de noviembre de 2026.** Se implementó en la web la opción B y la interpretación de preguntas con Claude. Este documento conserva la propuesta original y la decisión del equipo. [Arquitectura vigente del consultor](consultor-belo.md#interpretación-de-preguntas-y-datos-financieros)

## Por qué lo planteamos

- El reto de Banca agéntica de Belo pide que el agente explique en lenguaje simple qué hizo, por qué y cuánto dinero involucró.
- El criterio de innovación (20 %) pregunta si el proyecto «usa la IA con intención».
- Al redactar la propuesta, el consultor reconocía la intención por palabras clave y las explicaciones salían de plantillas fijas.

Esta propuesta deja por escrito qué podría hacer un modelo, qué no debería hacer y qué cuesta, para que el equipo decida si entra antes del 1 de diciembre.

## Punto de partida de la propuesta

- Cada operación (Pix, transferencia, conversión) queda en el registro con datos estructurados: destino, importe cotizado, débitos por moneda, motivo, reglas que la permitieron o la bloquearon, resultado y saldo después (`shared/praxis-rules.mjs`, funciones `decisionEntry` y `describeDecision`).
- La frase en lenguaje simple se arma con una plantilla en español y se muestra en «Estado de la operación» y en «Registro».
- El saldo se estima al confirmar y se vuelve a leer de belo cuando la operación se liquida (`shared/praxis-guard.mjs`).
- Ventaja: la frase es exacta y reproducible. Límite: no responde preguntas, no adapta el tono y no relaciona varias operaciones entre sí.

## Lo que un modelo no debería hacer

La frase de cada operación es el registro de auditoría de dinero que se movió. Un modelo puede cambiar un número, omitir un «no» o atribuir el permiso a una regla equivocada. Por eso, en cualquier opción:

- El importe, la moneda, el destino, la regla aplicada y el saldo salen siempre del registro estructurado, nunca del texto que genere el modelo.
- El modelo no decide si una operación se permite ni puede confirmarla. Las reglas y el bloqueo siguen en `shared/praxis-guard.mjs`, como pide la guía del reto: «no depender únicamente de las instrucciones del modelo de IA».

## Opciones

### A. Mantener solo las plantillas

Sin cambios. Cero riesgo y cero costo, pero no suma al criterio de innovación.

### B. Un modelo que responde preguntas sobre el registro (recomendada)

La plantilla sigue siendo el registro. Encima, el consultor acepta preguntas abiertas («¿por qué me bloqueó el Pix de ayer?», «¿cuánto gasté en Pix este mes?», «¿cuánto me queda del presupuesto?») y el modelo responde leyendo solo las entradas del registro y las reglas configuradas.

- Cada respuesta cita las entradas que usó, para que la persona pueda comprobarla en «Registro».
- Si la pregunta no se puede responder con el registro, el modelo lo dice en lugar de suponer.
- Muestra un uso de la IA con intención: explicar y relacionar decisiones ya tomadas, sin tocar el dinero.

### C. Un modelo que reescribe la frase de cada operación

El modelo redacta la explicación a partir de la entrada del registro, con un tono más natural o adaptado a la persona.

- Antes de mostrarla, Praxis verifica que cada importe y moneda del texto aparezca en la entrada. Si algo no coincide, se muestra la plantilla.
- Suma poco frente a B: la plantilla ya es clara, y el riesgo cae justo sobre el texto que tiene que ser exacto.

## Qué hace falta para B o C

- **Dónde corre.** En el teléfono la app llama directo al MCP de belo y no hay servidor propio (ver la sección Restricciones de `docs/superpowers/specs/2026-11-28-reglas-y-registro-design.md`). La clave del proveedor del modelo no puede ir dentro de la app ni en el repositorio público. Hace falta un intermediario mínimo: el proxy de Metro alcanza para la demo web, y para el teléfono haría falta una función pequeña desplegada aparte.
- **Privacidad.** Las entradas incluyen nombres, claves Pix, direcciones e importes. En la demo son datos ficticios. Con una cuenta real habría que avisar a la persona que esos datos se envían al proveedor del modelo, y enviar solo los campos necesarios.
- **Costo.** Cada pregunta es una llamada al modelo. Con el volumen de una demo el costo es bajo, pero alguien del equipo tiene que poner la cuenta y la clave.
- **Modo demo.** Sin clave configurada, el consultor sigue funcionando como hoy y la demo no depende del modelo.
- **Plazo.** B es una pantalla de preguntas más el intermediario. Es viable antes del 1 de diciembre solo si no compite con la demo de punta a punta (RF-04), que tiene prioridad.

## Recomendación

Hacer B si el equipo tiene tiempo después de cerrar la demo de punta a punta, y presentarla en el pitch como «la IA explica, las reglas deciden». Descartar C. Si no hay tiempo, quedarse con A y mencionar B como paso siguiente.

## Para decidir en equipo

1. ¿Entra B en esta entrega o queda como paso siguiente en el pitch?
2. ¿Quién pone la cuenta del proveedor del modelo y dónde vive la clave?
3. ¿Alcanza con que funcione en la demo web, o tiene que funcionar también en el teléfono?
4. ¿Qué texto mostramos para avisar que las preguntas se envían a un proveedor externo?

## Decisión (29 de noviembre de 2026)

El equipo eligió la opción B y, además, que el modelo interprete todas las preguntas del consultor, no solo las del registro. El consultor usa `claude-haiku-5-5` en la web con salida estructurada, valida en el servidor la herramienta, las citas y cada cifra de la respuesta, y vuelve a las palabras clave si el modelo no está disponible, falla o tarda. La app del teléfono sigue con palabras clave. Diseño: `docs/superpowers/specs/2026-11-29-consultor-con-llm-design.md`.
