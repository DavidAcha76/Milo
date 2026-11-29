# Milo

Milo es un consultor de banca agéntica para freelancers y equipos de Latinoamérica que cobran y manejan dinero en distintas monedas. Amplía lo que podés hacer con una cuenta de belo con herramientas y flujos integrados para recibir un cobro internacional, repartir el anticipo de un proyecto, cubrir gastos hasta el próximo ingreso y seguir metas de ahorro. La propuesta es que belo sea la cuenta principal desde la que organizás y usás tu plata.

El **Consultor** conecta esos recorridos. Podés preguntarle si llegó un cobro o cuánto te queda disponible hasta el próximo ingreso. Usa los datos de la cuenta y lo que anotaste en Milo, como cobros esperados, compromisos, reservas y preferencias. Según tu perfil de ingresos, tus gastos esenciales y tus metas, las herramientas te ayudan a calcular cuánto apartar, repartir un ingreso o preparar un pago. En la web, con Claude configurado, el Consultor interpreta preguntas en lenguaje natural y explica decisiones del **Registro**. Las mismas herramientas se pueden abrir directamente desde el catálogo.

## Qué podés hacer

- **Cobrar y verificar.** Compartí una ficha de depósito cripto con QR y verificá la acreditación con el comprobante de belo.
- **Pagar y convertir.** Cotizá transferencias, retiros por Pix o cambios de moneda. También podés repetir un pago, preparar una remesa o buscar los reintegros de un Pix compartido.
- **Organizar tus ingresos.** Repartí cobros de proyectos, calculá cuánto queda libre entre cobros y usá tu perfil para distribuir un ingreso entre gastos y reservas. Seguí tus metas con el saldo o con una alcancía existente de belo.
- **Revisar tus movimientos.** Abrí comprobantes, clasificá gastos y compará el cierre de cada mes.

## Reglas, aprobación y registro

En **Reglas** elegís qué operaciones puede preparar Milo y fijás, por moneda, un presupuesto mensual, un tope por operación y un saldo mínimo a conservar. Milo revisa los débitos de la cotización contra tus límites y los compromisos de **Entre cobros**. Si la operación queda habilitada, revisás la cotización y aprobás el movimiento en belo. Si la bloquea, Milo te muestra el motivo y el máximo permitido cuando puede calcularlo.

En **Registro** quedan las operaciones que llegaron a la revisión de reglas. Cada entrada explica qué se revisó, cuánto dinero estaba involucrado, cómo se aplicaron tus reglas y en qué terminó. Cuando se liquida una operación, Milo consulta el saldo restante. Podés tocar cada paso en el Registro para ver dónde avanzó o se detuvo.

## Probar en el navegador

Usá una versión de Node.js compatible con [package.json](package.json).

```sh
npm ci
npm run web
```

Abrí [http://localhost:8081](http://localhost:8081). Expo sirve la interfaz y reenvía la API y el login al servidor de Milo en el puerto 8787. El servidor usa Postgres embebido (PGlite) en la carpeta `.data/`.

### Demo de punta a punta

1. En **Cuenta**, elegí **Probar la demo**. Una cuenta de ejemplo nueva empieza con 1.000 USDC.
2. En **Consultor → Reglas**, agregá **USDC**, fijá **Mínimo a conservar** en 950 y tocá **Guardar reglas**.
3. En **Consultor → Pagar con belo → Transferencia**, poné `ana.demo` como destino, `BELOTAG` como tipo y `USDC` como moneda. Cotizá **100 USDC**. Milo bloquea el envío y muestra un máximo de **50 USDC**.
4. Cambiá el importe a **50 USDC**, pedí otra cotización y tocá **Confirmar en la demo → Aprobar en la demo**. El saldo ficticio queda en **950 USDC**.
5. Abrí **Consultor → Registro** para ver la operación bloqueada y la completada, con la explicación y el detalle de cada paso.

## Conectar belo y desplegar

En **Conexión**, podés entrar con permisos de consulta o habilitar operaciones. La app web guarda el acceso cifrado en el servidor y aplica allí las reglas. La app nativa se conecta directamente al MCP de belo y aplica las reglas en el dispositivo. La demo usa saldos y aprobaciones simulados.

- [Guía de uso](docs/guia-de-uso.md) para conectar tu cuenta y recorrer las herramientas.
- [Arquitectura y referencia del MCP de belo](docs/consultor-belo.md) para conocer el consultor, las reglas y la integración.
- [Despliegue web](docs/deploy.md) para configurar Postgres, OAuth y el uso opcional de Claude.

## Probar en el teléfono

Para Android necesitás JDK 17, plataforma Android 37, Build Tools 37.0.0 y NDK 27.1.12297006. Usá un teléfono o emulador para abrir la app.

```sh
npm ci
npm run android
```

En macOS con Xcode usá `npm run ios`. El login de belo requiere la compilación de desarrollo de Milo con su módulo nativo de retorno. Después de instalarla, `npm start` vuelve a levantar Metro.
