# Praxis

App en React Native con Expo para conectar una cuenta de belo a su MCP. El **Consultor** reúne recepción cripto, movimientos, pagos y conversiones, proyectos, reintegros, remesas, perfiles, planificación entre cobros y metas. Podés entrar con permisos de consulta, habilitar operaciones cuando las necesites o probar con una cuenta ficticia. **[Guía de uso con todos los flujos](docs/guia-de-uso.md)** · [Arquitectura técnica](docs/consultor-belo.md)

## Probar en el navegador

```sh
npm ci
npm run web
```

`npm run web` levanta dos procesos: el servidor de Praxis en el puerto 8787, con una base Postgres embebida (PGlite) en `.data/`, y Expo en `http://localhost:8081`. Expo reenvía `/api` y `/auth` al servidor, así que el navegador usa un único origen, igual que en producción. Cada pantalla tiene su dirección (`/consultor/verify`, `/conexion`…) y el botón Atrás del navegador funciona. [Expo para web](https://docs.expo.dev/workflow/web/)

## Publicar la web

La web desplegada usa un servidor propio con Postgres. El token de belo queda en el servidor, cifrado, y el navegador solo recibe una cookie `httpOnly`. Las reglas se aplican en el servidor y los datos de cada cuenta se sincronizan entre dispositivos. [Cómo desplegar y cómo funciona el servidor](docs/deploy.md)

```sh
npm run build:web
npm run start:server
```

## Reglas y registro

En **Reglas** elegí qué operaciones puede preparar Praxis (Pix, transferencia, conversión) y fijá, por moneda, un presupuesto del mes, un tope por operación y un mínimo a conservar. Un campo vacío no pone límite. Al cotizar, Praxis compara la operación con tus reglas, el saldo y los compromisos de **Entre cobros**. Si incumple una regla, la pantalla muestra el motivo y el máximo permitido, y el botón de aprobación queda deshabilitado. **Registro** muestra cada operación comprobada, bloqueada, solicitada, completada o rechazada, con una explicación en lenguaje simple. Después de cada pago, Pix o conversión, **Estado de la operación** muestra esa misma explicación: qué se pagó, a quién y cuánto se debitó, el motivo cuando el pago viene de un compromiso, proyecto, remesa o pago repetido, qué reglas lo permitieron y el saldo que queda: estimado mientras belo procesa y releído de belo cuando se liquida.

Para probarlo con una cuenta de ejemplo nueva (1.000 USDC), fijá un mínimo de 950 USDC y cotizá una transferencia de 100 USDC: Praxis la bloquea e indica que podés pagar hasta 50 USDC.

En la web, el servidor de Praxis comprueba las reglas y reserva el importe en una sola transacción de Postgres antes de pedir la aprobación, así que editar el navegador no permite saltearlas. En la app nativa la comprobación ocurre en el dispositivo. En todos los casos belo exige la aprobación de la persona.

## Probar en el teléfono

Usá Node.js 22.13+, 24.3+ o 26+. Para compilar en Android instalá JDK 17, la plataforma Android 37, Build Tools 37.0.0 y el NDK 27.1.12297006 con sus licencias desde Android Studio. Usá un teléfono o emulador para abrir la app. Para iOS necesitás macOS y Xcode.

```sh
npm ci
npm run android
```

Para iOS, usá `npm run ios`. Después de instalar la compilación de desarrollo, `npm start` vuelve a levantar Metro. El login necesita una compilación de Praxis con su módulo nativo y su esquema de retorno. [Compilaciones de desarrollo y OAuth en Expo](https://docs.expo.dev/guides/authentication/)

1. Abrí la pestaña **Conexión** y tocá **Continuar con belo**. Entrá en el sitio oficial de belo con Google o con el código de correo de tu cuenta verificada y habilitada.
2. Revisá los permisos y autorizá Praxis. Cuando aparezca el botón **Abrir Praxis** en el navegador, podés usarlo si la app no se abrió sola.
3. En Praxis, abrí **Ver catálogo** para consultar las herramientas habilitadas. **Desconectar cuenta** borra el acceso guardado en el dispositivo. El acceso emitido por belo vence según su vigencia.

## Integración

- `src/belo/oauth.ts` descubre los metadatos de belo, registra un cliente público sin secreto e inicia OAuth con PKCE S256 en la app nativa, que guarda el acceso en SecureStore. En web, `server/belo-oauth.mjs` hace ese mismo recorrido desde el servidor y `src/belo/connection.web.ts` solo habla con la API de Praxis.
- `shared/belo-mcp.mjs` es el único cliente del MCP de belo. Lo usan la app nativa (`src/belo/rpc.js`) y el servidor. En web, `src/belo/rpc.web.js` envía cada llamada a `/api/belo/call`.
- `modules/local-oauth-callback` recibe el retorno en `127.0.0.1` en un puerto temporal. El registro de belo acepta esa dirección y exige el puerto exacto, por lo que Praxis registra el cliente para ese intento. El módulo valida el estado y mantiene el código de OAuth en memoria. El enlace que reabre la app lleva únicamente a Praxis.
- `src/belo/mcp.ts` consulta el catálogo del conector. `src/belo/rpc.js` ejecuta las llamadas del consultor mediante el mismo acceso OAuth y valida las herramientas del catálogo configurado. `shared/belo-consultor.mjs` comparte cálculos y reglas de decisión entre los flujos.

[Metadatos del MCP de belo](https://b2b.belo.app/.well-known/oauth-protected-resource) · [Metadatos OAuth de belo](https://bifrost.belo.app/.well-known/oauth-authorization-server) · [Transporte MCP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

## Referencia de herramientas

Los 18 ejemplos cubren las herramientas visibles en el conector consultado. Cada argumento se envía como `params.arguments` de una llamada `tools/call`. Usá `tools/list` para verificar los nombres, esquemas y permisos de la sesión que estés integrando. Los valores son ilustrativos. Reemplazá los identificadores entre `< >` con valores de la respuesta anterior y conservá los importes como cadenas decimales.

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
