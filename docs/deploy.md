# Despliegue de la web

La web de Milo se sirve desde un servidor Node (`server/`) que además guarda los datos en Postgres y habla con belo. La app nativa no lo necesita: se conecta directo con belo y guarda sus datos en el teléfono.

## Desplegar en Render

El repositorio incluye `render.yaml` con un servicio web (Docker) y una base Postgres.

1. En Render, elegí **New → Blueprint** y conectá este repositorio.
2. Render crea la base, genera `SESSION_SECRET` y toma la dirección pública del servicio (`RENDER_EXTERNAL_URL`). Para habilitar Claude, agregá `ANTHROPIC_API_KEY` como secreto del servicio. El resto del producto funciona con la configuración del Blueprint.
3. Cuando el deploy termine, abrí la dirección del servicio y probá **Conexión → Continuar con belo**.

En otro proveedor, construí la imagen con el `Dockerfile` y definí estas variables (ver `.env.example`):

| Variable | Para qué sirve |
|---|---|
| `DATABASE_URL` | Conexión a Postgres. Si el proveedor exige TLS, agregá `?sslmode=require` |
| `SESSION_SECRET` | Al menos 32 caracteres aleatorios. Cifra los tokens de belo guardados. Cambiarlo cierra todas las sesiones |
| `PUBLIC_URL` | Dirección pública con `https://`, sin barra final |
| `TRUST_PROXY` | `1` si hay un proxy delante (Render, Fly, Railway), para limitar pedidos por la IP real |
| `OAUTH_REDIRECT_URI` | Opcional. Solo si belo autoriza tu dominio (ver abajo) |
| `ANTHROPIC_API_KEY` | Opcional. Habilita la interpretación de preguntas y las explicaciones sobre Reglas y Registro con Claude. Sin clave, el consultor usa palabras clave |
| `MILO_LLM_MODEL` | Opcional. Modelo de Claude del consultor. Por defecto `claude-haiku-5-5` |
| `MILO_LLM_DAILY_LIMIT` | Opcional. Máximo de consultas al modelo por día UTC. El límite se comparte entre las personas y se cuenta en memoria por instancia. Por defecto 2000 |

El servidor aplica las migraciones al arrancar y expone `GET /healthz` para el chequeo de salud. Está pensado para **una sola instancia**: las cotizaciones recién pedidas se recuerdan en memoria, así que con varias instancias una confirmación podría pedir que se vuelva a cotizar.

## Cómo se conecta belo en el deploy

belo solo acepta volver, después del login, a direcciones locales (`http://127.0.0.1`), a dominios `https` que belo autoriza o a esquemas de app. Un dominio nuevo no está en esa lista, así que la web desplegada usa un flujo de dos pasos:

1. Milo abre el login de belo en otra pestaña.
2. Al terminar, belo redirige a `http://127.0.0.1:8765/praxis/callback?...`. La pestaña muestra un error de conexión porque nada escucha en esa dirección. La persona copia esa dirección y la pega en Milo.
3. El servidor valida que el intento lo haya iniciado ese mismo navegador (cookie de login), que no haya vencido (15 minutos) y que se use una sola vez, y canjea el código con el secreto PKCE que nunca salió del servidor. Un código copiado por otra persona no sirve.

Si belo autoriza el dominio, definí `OAUTH_REDIRECT_URI=https://tu-dominio/auth/callback` y el login vuelve solo, sin pegar nada. En desarrollo (`npm run web`) el retorno es local y también es automático.

## Qué guarda el servidor

| Tabla | Contenido |
|---|---|
| `accounts` | Una fila por cuenta de belo. La cuenta se identifica por el `sub` del token de belo y, si no viene, por las direcciones de depósito |
| `settings` | Reglas, metas, planes, categorías, registro de operaciones y la aprobación en curso, como JSON con número de versión |
| `sessions` | Hash de la cookie, tokens de acceso y renovación cifrados con AES-256-GCM, permisos y vencimiento (30 días con renovación) |
| `login_attempts` | Intentos de login en curso: hash del `state`, del navegador y el verificador PKCE cifrado. Vencen a los 15 minutos |
| `oauth_clients`, `route_aliases` | El cliente registrado en belo y las direcciones de depósito que identifican cada cuenta |

Los datos de una cuenta real se guardan en el servidor. Para la demo, el navegador usa `localStorage` con datos ficticios que se borran al salir. **Borrar mis datos guardados**, en Conexión, elimina del servidor los datos que Milo guardó para la cuenta.

## Seguridad

- **Token fuera del navegador.** El token de belo nunca llega al navegador. La cookie de sesión es `httpOnly`, `Secure` y `SameSite=Lax`, y en la base solo queda su hash.
- **Pedidos del mismo origen.** Todo pedido que modifica datos exige el mismo origen (`Origin`), lo que bloquea el CSRF.
- **Reglas en el servidor.** Comprobar las reglas y reservar el importe ocurre en una transacción con bloqueo de fila, así que dos confirmaciones simultáneas no superan el presupuesto. El registro de decisiones solo lo escribe el servidor.
- **Catálogo y permisos.** El servidor solo reenvía herramientas del catálogo de belo y rechaza confirmaciones si la sesión no tiene permiso para operar.
- **Encabezados.** CSP sin scripts externos ni en línea, `frame-ancestors 'none'`, HSTS, `Referrer-Policy: no-referrer`, y `Cache-Control: no-store` en la API.
- **Límites de uso.** 300 pedidos por minuto por sesión y 30 intentos de login cada 10 minutos por IP. Hay tope de tamaño en cada cuerpo de pedido.
- **Consultor con Claude.** Si está habilitada, la ruta `POST /api/consultor` envía a Anthropic la pregunta, la moneda preferida, las reglas, el resumen del presupuesto mensual y hasta 30 entradas recientes del Registro. Las entradas pueden incluir el destino, el importe, el motivo de un bloqueo y el saldo tras una operación. Las consultas de saldos y movimientos se hacen por el MCP de belo con la sesión de Milo. La ruta de Claude funciona también en la demo, con 20 preguntas por minuto por sesión o IP y el límite de `MILO_LLM_DAILY_LIMIT`. El servidor valida la herramienta sugerida, comprueba las cifras y filtra las citas a entradas conocidas.
- **Logs.** Los logs van en JSON y no incluyen tokens, cookies ni direcciones de retorno con código.

## Verificación local

```sh
npm run typecheck
npm run lint
npm test
npm run build:web
```

Para servir el export localmente, definí `NODE_ENV=production`, `PUBLIC_URL=http://localhost:8787`, `DATABASE_URL=pglite://.data/local` y un `SESSION_SECRET` aleatorio de al menos 32 bytes. Ejecutá `npm run start:server` y abrí [http://localhost:8787](http://localhost:8787). PGlite se instala con las dependencias de desarrollo. La imagen Docker usa Postgres.

`tests/server.test.mjs` prueba contra un belo simulado:
- el login por pegado
- que un código no sirva en otro navegador ni dos veces
- la protección de origen
- el catálogo cerrado
- los permisos de operación
- las versiones de los datos
- el presupuesto con confirmaciones simultáneas
- la renovación del token
- el cierre de sesión
- el borrado de datos
