# Consultor financiero de belo en Milo

En **Conexión** podés autorizar una cuenta de belo con permisos de consulta o de operación. En **Cuenta → Probar la demo** podés recorrer las mismas herramientas con datos ficticios. En Android o iOS, el login usa el módulo de retorno de la compilación de desarrollo de Milo. [Guía de uso](guia-de-uso.md)

## Interfaz

- **Recibir cripto.** Mostrá una ficha con moneda, red, dirección y memo cuando corresponda. El QR de datos puede leerse con la cámara. En una combinación compatible y con un importe válido, el QR ERC-681 incluye el token, su red y el importe. La interfaz conserva la copia manual. Las rutas vienen del MCP de belo. Si la consulta falla, podés reintentar desde Recibir cripto. Al verificar un depósito desde su ficha, Milo busca en la red elegida. [ERC-681](https://eips.ethereum.org/EIPS/eip-681) · [Contratos de USDC de Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses)
- **Movimientos.** Verificá un cobro por moneda, importe, nombre o referencia. Abrí su comprobante. El resumen usa los movimientos liquidados disponibles y diferencia entradas, salidas, comisiones y conversiones. Clasificá ingresos y gastos con etiquetas editables.
- **Pix compartido.** Elegí un Pix liquidado y repartí su importe en BRL en partes iguales o ponderadas. El cálculo conserva los centavos. Compartí el reparto y buscá posibles reintegros en los movimientos de belo. El comprobante muestra los débitos y los costos por moneda.
- **Repetir un pago y convertir.** Seleccioná un movimiento anterior, identificá el destino y pedí una cotización nueva. Para una conversión, elegí el par y el importe desde la interfaz. Milo solicita aprobación en belo después de que confirmás la revisión. Después consulta el estado de la operación.
- **Metas.** Fijá un importe de ahorro o de capital para inversión. Elegí una alcancía existente de la misma moneda, un saldo disponible o dejá la meta sin vincular. La sugerencia de reserva se basa en gastos esenciales acordes a la cobertura y al patrón de ingresos que confirmes. Consultá el rendimiento ya acreditado de alcancías y saldos cuando belo lo informe.
- **Proyectos.** Interpretá o editá un acuerdo con reintegros, importes fijos, producción y porcentajes. Vinculá un ingreso de belo y revisá cada parte. Las partes ambiguas siguen en revisión. Un reintegro se registra una vez en el proyecto. Podés preparar cada pago o marcar una parte que ya resolviste.
- **Remesas.** Partí de un aporte acreditado. Elegí un pago anterior o un destino nuevo, y escribí cuánto querés conservar. La nueva cotización muestra el saldo posterior en cada moneda de débito.
- **Perfiles.** Guardá un perfil de estudio, sueldo y comisiones, sueldo por objetivos, tienda o tesorería. Revisá la asignación con un abono real y, si corresponde, con el saldo observado de una alcancía. Una reserva anotada sirve para planificar en Milo. Las operaciones en una alcancía se gestionan en belo.
- **Entre cobros.** Guardá cobros esperados, vencimientos, prioridades, cargos recurrentes y reservas. Vinculá abonos y pagos liquidados de belo para ver el importe que sigue abierto. Desde un compromiso podés cotizar una transferencia o Pix, incluido un código Pix de copia y pega. También podés revisar una conversión. Los cargos de tarjeta y los servicios sin un canal del MCP se registran como compromisos del plan.
- **Reglas y registro.** Elegí qué operaciones puede preparar Milo y fijá, por moneda, presupuesto del mes, tope por operación y mínimo a conservar. Una cotización que incumple una regla muestra el motivo y, si se puede calcular, el máximo permitido. El Registro muestra el estado, la explicación y los cinco pasos que se pueden abrir para entender el resultado.
- **Pendientes y cierre.** Revisá cobros por conciliar, pagos en curso, partes de un reparto y movimientos por clasificar. Compará meses y compartí el detalle como CSV. Las preferencias y las categorías recordadas se pueden editar.

## Arquitectura

El catálogo del MCP define un conjunto acotado de recorridos. Compartir los mismos cálculos entre la pantalla y el consultor permite verificar cada recomendación con los movimientos que ve la persona. Las consultas conversacionales ofrecen evidencia o llevan a un flujo guiado. El control que pide una aprobación muestra el destino y el costo de la cotización específica.

### Interpretación de preguntas y datos financieros

`src/belo/AgentPanel.js` elige el recorrido a partir de la pregunta y abre la herramienta o consulta los datos necesarios. Los saldos, cobros, movimientos y alcancías reales salen del MCP de belo. Para calcular qué queda disponible entre cobros, combina los saldos con los compromisos y reservas guardados en Milo. `shared/belo-consultor.mjs` implementa el reconocimiento por palabras clave, pagina la evidencia y aplica la política de metas. `shared/belo-finance.mjs` normaliza los comprobantes y calcula con enteros de precisión fija.

Con `ANTHROPIC_API_KEY` configurada, la web usa `POST /api/consultor` para que Claude identifique la herramienta y extraiga filtros como moneda, importe y período. También puede explicar reglas y decisiones con citas a entradas del Registro. `shared/consultor-llm.mjs` valida la salida estructurada, comprueba las cifras y filtra las citas. La respuesta puede abrir un formulario con datos precargados. La cotización, la comprobación de límites y la aprobación siguen el recorrido de la operación. Ante un fallo o sin modelo configurado, la web usa palabras clave, igual que la app nativa. [Configuración y datos que recibe Claude](deploy.md#seguridad)

### Sesión, reglas y aprobación

En la web, el servidor de Milo (`server/`) hace el login con OAuth y PKCE, guarda el token cifrado en Postgres y reenvía al MCP las herramientas permitidas. El navegador recibe una cookie `httpOnly`. La app nativa hace el login directo con belo y guarda el token en SecureStore. Etiquetas, metas, planes, reglas, registro y la aprobación en curso se guardan por cuenta, en Postgres en la web y en el dispositivo en la app nativa. El historial y el estado de cada operación se consultan en belo. Si el resultado de una solicitud queda incierto, **Pendientes** permite consultar el mismo identificador. Si el importe liquidado difiere del previsto, podés conciliar el comprobante desde **Pendientes**. El compromiso conserva su saldo restante. [Servidor, base de datos y seguridad](deploy.md)

`shared/praxis-rules.mjs` define las reglas, la comprobación y el registro de decisiones. Antes de pedir la aprobación, `shared/praxis-guard.mjs` comprueba las reglas con los datos vigentes y reserva el importe en una sola escritura. En web corre en el servidor dentro de una transacción de Postgres con bloqueo de fila, así que dos pestañas o dispositivos no pueden superar el presupuesto. En la app nativa corre en el dispositivo. Las solicitudes en curso cuentan para el presupuesto del mes y para el saldo mínimo. **Pendientes** recupera las solicitudes guardadas por su identificador, incluso si el historial de belo todavía no las muestra. Los estados finales se conservan si llega una respuesta anterior. La aprobación se realiza en belo.

Para armar un QR de pago ERC-681, `shared/belo-receive.mjs` cruza las rutas devueltas por belo con los contratos y chain IDs conocidos de USDC y Twin Stablecoins. Las otras rutas conservan la ficha de depósito con los datos que devuelve belo.

## Modo demo

La demo usa el mismo recorrido de cotización, reglas, aprobación y registro con datos ficticios. También incluye **Proyectos → Cargar ejemplo de Valentina** y **Entre cobros → Cargar plan de ejemplo**. Este último permite vincular un abono de 1.000 USDC a un cobro esperado de 1.200 USDC, simular un Pix de 648 BRL y editar el alquiler. Las operaciones y los rendimientos disponibles en una cuenta real dependen de lo que exponga el MCP de belo. [Demo de punta a punta](../README.md#demo-de-punta-a-punta)

Los criterios de investigación, la política de recomendaciones y los ejemplos de evaluación están en [la skill praxis-finanzas](../skills/praxis-finanzas/SKILL.md).

## Integración

- `src/belo/oauth.ts` descubre los metadatos de belo, registra un cliente público sin secreto e inicia OAuth con PKCE S256 en la app nativa, que guarda el acceso en SecureStore. En web, `server/belo-oauth.mjs` hace ese mismo recorrido desde el servidor y `src/belo/connection.web.ts` solo habla con la API de Milo.
- `shared/belo-mcp.mjs` es el único cliente del MCP de belo. Lo usan la app nativa (`src/belo/rpc.js`) y el servidor. En web, `src/belo/rpc.web.js` envía cada llamada a `/api/belo/call`.
- `modules/local-oauth-callback` recibe el retorno en `127.0.0.1` en un puerto temporal. El registro de belo acepta esa dirección y exige el puerto exacto, por lo que Milo registra el cliente para ese intento. El módulo valida el estado y mantiene el código de OAuth en memoria. El enlace que reabre la app lleva únicamente a Milo.
- `src/belo/mcp.ts` consulta el catálogo del conector. `src/belo/rpc.js` ejecuta las llamadas del consultor mediante el mismo acceso OAuth y valida las herramientas del catálogo configurado. `shared/belo-consultor.mjs` comparte cálculos y reglas de decisión entre los flujos.

[Metadatos del MCP de belo](https://b2b.belo.app/.well-known/oauth-protected-resource) · [Metadatos OAuth de belo](https://bifrost.belo.app/.well-known/oauth-authorization-server) · [Transporte MCP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

## Referencia de herramientas

Los 18 ejemplos corresponden a la lista de herramientas que usa Milo, definida en `shared/belo-actions.mjs`. Cada argumento se envía como `params.arguments` de una llamada `tools/call`. Usá `tools/list` para verificar los nombres, esquemas y permisos de la sesión que estés integrando. Los valores son ilustrativos. Reemplazá los identificadores entre `< >` con valores de la respuesta anterior y conservá los importes como cadenas decimales.

### Consultas

| Herramienta | Argumentos de ejemplo | Resultado esperado |
| --- | --- | --- |
| `belo_get_balances` | `{}` | Saldos disponibles por moneda y tasas de rendimiento donde correspondan. |
| `belo_get_deposit_addresses` | `{"currency":"USDT"}` | Direcciones de depósito de USDT por red. Verificá que la red de envío coincida. |
| `belo_list_transactions` | `{"currency":"USDT","page":1,"limit":10}` | Primeros diez movimientos en esa moneda, de más reciente a más antiguo. |
| `belo_get_transaction` | `{"transactionId":"<id de la transacción>"}` | Detalle y estado actual de ese movimiento u operación. |
| `belo_list_contacts` | `{"search":"Ana"}` | Contactos coincidentes. Si aparecen varias personas o cuentas, elegí el destino explícitamente. |
| `belo_get_contact` | `{"contactId":"<id del contacto>"}` | Cuentas y direcciones almacenadas del contacto elegido. |
| `belo_list_vaults` | `{}` | Alcancías de la cuenta y sus saldos. |
| `belo_get_vault` | `{"vaultId":"<id de la alcancía>"}` | Detalle de una alcancía y su rendimiento acumulado. |
| `belo_get_transfer_networks` | `{"currency":"USDT"}` | Redes y vías disponibles para enviar USDT, con mínimos, máximos y comisiones. Consultalo antes de cotizar envíos cripto o entre cuentas belo. |
| `belo_get_pix_payout_price` | `{"brlAmount":"10.00"}` | Precio indicativo para un retiro por Pix de 10 BRL. |

### Transferencias, conversión y Pix

| Herramienta | Argumentos de ejemplo | Resultado esperado |
| --- | --- | --- |
| `belo_preview_transfer` | `{"address":"<belotag>","addressType":"BELOTAG","currency":"USDT","quoteAmount":"5.00"}` | Cotiza un envío interno y devuelve su `id`. Para CVU, CBU o alias usá el tipo correspondiente y `ARGt`. Para cripto, usá la red disponible que coincide con la dirección. |
| `belo_confirm_transfer` | `{"transactionId":"<id de la cotización>"}` | Solicita la aprobación del envío en belo. |
| `belo_preview_swap` | `{"pairCode":"USDT/ARGt","type":"BUY","quoteCurrency":"ARGt","quoteAmount":"1000.00"}` | Cotiza la compra de USDT con pesos argentinos y devuelve su `id`. |
| `belo_confirm_swap` | `{"transactionId":"<id de la cotización>"}` | Solicita la aprobación de la conversión en belo. |
| `belo_accept_pix_payout_terms` | `{"acceptedTerms":true}` | Solicita la aprobación de los términos de Pix cuando sean requeridos. La persona debe aceptar expresamente esos términos antes de solicitarlo. |
| `belo_find_pix_recipient` | `{"address":"<clave Pix>"}` | Verifica el titular de la clave. Hacé una consulta por clave y pedí el dato correcto si la búsqueda viene vacía. |
| `belo_preview_pix_payout` | `{"address":"<clave Pix>","amount":"10.00"}` | Cotiza el retiro por Pix por 10 BRL con nombre del destinatario, costos, vencimiento y saldo a debitar. |
| `belo_confirm_pix_payout` | `{"transactionId":"<id de la cotización>"}` | Solicita la aprobación del retiro en belo. |

### Aprobación y seguimiento

1. Antes de solicitar la aprobación, mostrá el destino, los importes, los saldos que se debitarán, la comisión, el tipo de cambio cuando corresponda y el vencimiento. Para Pix mostrá también el nombre del destinatario y el monto en BRL.
2. Pedí aprobación explícita de esa cotización. Si belo devuelve un enlace, la persona abre el enlace y aprueba en belo con su código de correo. Si indica que se envió una notificación a la app de belo, la persona aprueba allí.
3. Si la aprobación usa enlace y la herramienta permite esperar, consultá la misma solicitud con el mismo `transactionId` o `requestId` y `waitForApproval: true`, según corresponda. Para transferencias, conversiones y Pix, consultá `belo_get_transaction` hasta que la operación se complete o falle. Si belo indica que se rechazó o venció, el flujo termina. Una cotización nueva requiere una aprobación nueva.
