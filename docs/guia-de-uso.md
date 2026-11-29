# Guía de uso de Milo

Milo se conecta a tu cuenta de belo para ayudarte a ver tu plata, cobrar, pagar y organizarte. **Milo nunca mueve dinero por su cuenta.** Prepara cada operación, te muestra cuánto cuesta y te pide que la apruebes en belo. Si no la aprobás, no pasa nada.

## Antes de empezar

La app tiene cuatro pestañas. En el teléfono están abajo y en la computadora, a la izquierda.

| Pestaña | Para qué sirve |
|---|---|
| **Cuenta** | Ver tu saldo, la actividad semanal por moneda y los últimos movimientos |
| **Consultor** | Hacer preguntas y usar todas las herramientas |
| **Conexión** | Conectar o desconectar tu cuenta de belo |
| **Guía** | Consultar cómo funciona cada tarea y abrirla desde su ficha |

### Probar sin cuenta

En **Cuenta**, tocá **Explorar con datos de ejemplo**. En esa misma pestaña vas a ver una cuenta inventada con 1.000 USDC y sus últimos movimientos. Tocá un movimiento para ver el comprobante. También podés ver las alcancías desde **Cuenta** o abrir sus metas desde **Consultor**, donde un cartel violeta identifica la demo. Para terminar la prueba, tocá **Salir de la demo** en Cuenta o **Salir** en Consultor.

### Conectar tu cuenta de belo

1. Abrí **Conexión** y tocá **Continuar con belo**. Si además querés pagar o convertir desde Milo, elegí **Conectar con permisos para operar**.
2. Entrá a belo con Google o con el código que te llega por correo. Esto pasa en el sitio de belo: Milo nunca ve tu contraseña.
3. Aceptá los permisos. Al volver a Milo, la pestaña Conexión dice **Conectada**.

Si abrís una tarea desde **Guía** antes de conectar, podés elegir **Conectar mi cuenta de belo** o **Probar con datos de ejemplo**. Al terminar, Milo abre la tarea que elegiste.

**En la versión web publicada** hay un paso más, porque belo todavía no reconoce la dirección de Milo:

1. belo se abre en otra pestaña. Cuando terminás de entrar, esa pestaña muestra un error del tipo "no se puede acceder a este sitio". Es lo esperado.
2. Copiá la dirección completa de esa pestaña. Empieza con `http://127.0.0.1`.
3. Volvé a Milo, pegala en **Último paso** y tocá **Completar conexión**.

Esa dirección solo sirve en tu navegador, una sola vez y durante 15 minutos. La sesión queda abierta hasta 30 días, o hasta que toques **Desconectar cuenta**.

## Cómo funciona un pago

Pagar, convertir monedas y repetir un pago siguen siempre los mismos pasos:

1. **Completás los datos.** Indicás a quién le pagás, en qué moneda y cuánto.
2. **Pedís una cotización.** belo informa cuánto se descuenta de tu saldo, la comisión, el tipo de cambio si corresponde y hasta cuándo vale ese precio.
3. **Milo revisa tus reglas.** Si el pago supera un límite que pusiste, Milo lo frena, te explica por qué y te dice cuánto podrías pagar. Ver [Reglas](#reglas).
4. **Aprobás en belo.** Milo pide la aprobación y vos la das en la app de belo o en el enlace que te muestra.
5. **Seguís el resultado.** Debajo del formulario aparece **Estado de la operación**: en proceso, completada, rechazada o vencida. Cuando termina, muestra cuánto te quedó de saldo.

Mientras Milo espera una respuesta importante (una cotización o una aprobación), arriba aparece **Procesando…** y no podés iniciar otra operación. Las consultas comunes, como ver movimientos o buscar un contacto, cargan por detrás con el aviso **Actualizando…** y podés seguir usando la pantalla.

## El consultor

El consultor responde preguntas sobre tu cuenta y te lleva a la herramienta indicada. Escribí en **Preguntale al consultor**, en la pestaña **Consultor**. Tocá la tarjeta para ocultar la consulta o volver a mostrarla.

### Cómo preguntarle

Escribí tu pregunta y tocá **Consultar** o presioná **Enter**. En **Ver todas las herramientas** también podés buscar por nombre o elegir una categoría.

Probá con una de estas preguntas:

- ¿Me llegó un cobro?
- ¿Qué puedo cubrir hasta mi próximo cobro?
- Quiero repartir un anticipo de proyecto
- ¿Qué tengo pendiente?

En la web, el consultor entiende tu pregunta con Claude, el modelo de lenguaje de Anthropic, así que podés escribir como hablás («quiero pagarle 20 USDC a Ana», «mandale plata a Luz»). Debajo de la consulta lo avisa: las preguntas, tus reglas y tu registro se procesan con Claude. Si el modelo no está disponible o tarda, el consultor reconoce la pregunta por las palabras que usás, como en la app del teléfono. No inventa respuestas: cuando da un dato de tu cuenta, lo saca de belo en ese momento y te dice cuándo lo consultó.

También responde preguntas sobre tus **Reglas** y tu **Registro**, por ejemplo «¿por qué se bloqueó el pago a Ana?» o «¿cuánto me queda del presupuesto de USDC?». La respuesta usa solo tus reglas y las decisiones guardadas, y debajo aparece un botón por cada operación en la que se basó, que abre el Registro. Milo descarta cualquier respuesta con una cifra que no esté en esos datos.

### Qué entiende y qué hace

Algunas preguntas tienen **respuesta directa**: el consultor busca el dato en belo y te lo muestra ahí mismo.

| Si preguntás algo como… | El consultor responde… |
|---|---|
| «¿Me llegó un cobro de María?» o «¿Me llegó un cobro de 300 USDC?» | Busca ingresos que coincidan con el nombre o el importe y te dice si encontró uno, varios o ninguno. Muestra hasta tres coincidencias con acceso a cada comprobante |
| «¿Qué pasó con mi plata esta semana?» o «¿Cuánto gasté este mes?» | Un resumen de lo que entró y lo que salió en ese período, por moneda |
| «¿Cuánto saldo tengo?» o «¿Cuánto tengo en USDC?» | Tu saldo disponible en cada moneda, o solo en la que nombraste |
| «¿Cómo van mis alcancías?» | Tus alcancías con el saldo de cada una (hasta cuatro) |
| «¿Qué puedo cubrir hasta mi próximo cobro?» | Cuánto te queda libre en cada moneda después de apartar lo que ya tenés comprometido en [Entre cobros](#entre-cobros) |

Para todo lo demás, el consultor te explica en una frase qué podés hacer y te ofrece un botón **Abrir…** que te lleva a la herramienta correcta. Si tu pregunta incluía un importe, una moneda o un período, la herramienta se abre con esos datos ya cargados.

| Si mencionás… | Te lleva a |
|---|---|
| recibir, dirección, depositar, QR | Recibir cripto |
| llegó, entró, acreditó, verificar | Verificar un cobro |
| semana, movimientos, gastos, gasté, comprobante | Revisar mis movimientos |
| saldo, disponible | Consultar mi saldo |
| pagar, transferir, enviar | Pagar con belo |
| repetir, otra vez, mismo monto | Repetir un pago |
| convertir, cambiar | Convertir monedas |
| dividir o repartir un Pix | Dividir un Pix |
| meta, alcancía, ahorro, rendimiento | Metas y alcancías |
| remesa, aporte familiar | Remesas |
| proyecto, acuerdo, anticipo, honorarios | Proyectos |
| perfil, comisión, sueldo | Perfiles |
| próximo cobro, compromiso, vencimiento, factura | Entre cobros |
| pendiente, en proceso | Pendientes |
| cierre de mes, comparar meses | Cierre de mes |
| regla, límite, presupuesto, tope, mínimo | Reglas |
| registro, decisiones | Registro |
| preferencias, moneda preferida | Preferencias |

### Cómo interpreta los detalles

- **Período.** Si decís «hoy», mira solo hoy. «Este mes» cubre desde el día 1. «Mes» o «30 días» cubre los últimos 30 días. Si no decís nada, mira la última semana.
- **Importe y moneda.** Entiende frases como «300 USDC» o «1500 ARS». Si nombrás una moneda sin importe, filtra por esa moneda.
- **Persona.** Si la pregunta termina con «de» y un nombre («¿me llegó algo de Ana?»), busca ese nombre.
- **Moneda preferida.** Si elegiste una en [Preferencias](#preferencias) y no nombrás ninguna, usa esa al buscar cobros y saldos.

### Lo que no hace

- **No paga por vos.** Aunque escribas «quiero pagar 50 USDC a Ana», solo abre el formulario con esos datos. La cotización y la aprobación las hacés vos.
- **Entiende las negaciones.** «No quiero pagar por Pix» no abre ningún pago.
- **No da consejos de inversión.** Si preguntás por préstamos, créditos, acciones o servicios de terceros, te dice qué puede hacer con tu cuenta de belo y no te manda a ninguna herramienta.
- **Muestra solo la última respuesta.** Si hacés dos preguntas seguidas, la respuesta de la primera se descarta.

## Herramientas

En **Consultor**, tocá **Ver todas las herramientas** para verlas agrupadas por lo que querés hacer.

### Cobrar y consultar

**Recibir cripto.** Elegí la moneda y la red que va a usar quien te envía. Milo muestra la dirección y un código QR para escanear. Podés agregar el importe que esperás, compartir los datos o copiar solo la dirección. Con **Verificar si llegó** buscás el depósito en tus movimientos. Siempre confirmá con quien te envía que use la misma red: si se equivoca de red, el dinero puede perderse.

**Verificar un cobro.** Buscá un ingreso por nombre, referencia, importe o moneda, en los últimos 7, 30, 90 o 180 días. Tocá **Ver comprobante** para ver el detalle de belo.

**Dividir un Pix.** Elegí un Pix que pagaste y decí entre cuántas personas se divide, incluida vos. Puede ser en partes iguales o distintas. Milo calcula cuánto te debe cada persona, te deja compartir el reparto y, con **Buscar reintegros**, busca si ya te devolvieron la plata.

**Consultar mi saldo.** Muestra cuánto tenés disponible en cada moneda y, si belo lo informa, cuánto te rindió este mes.

### Pagar y enviar

**Pagar con belo.** Elegí **Transferencia** o **Pix o QR Pix**.
- **Transferencia.** Buscá un contacto guardado en belo o escribí el destino: un usuario de belo, un CVU, CBU o alias, o una dirección cripto. **Comparar redes y límites** muestra las vías disponibles, sus comisiones y los montos mínimos.
- **Pix.** Pegá la clave o el código Pix. **Verificar titular** te muestra a nombre de quién está la clave antes de pagar. La primera vez, belo te pide aceptar sus términos de Pix.

Después seguís los pasos de [Cómo funciona un pago](#cómo-funciona-un-pago).

**Repetir un pago.** Elegí un pago que ya hiciste y Milo completa el destino y el importe. Belo te da una cotización nueva, porque el precio puede haber cambiado.

**Convertir monedas.** Elegí la moneda que entregás, la que querés recibir y el importe. La cotización muestra cuánto vas a recibir.

**Remesas.** Pensado para cuando recibís plata para enviar a tu familia. Elegí el aporte que llegó, decí cuánto querés quedarte y a quién va el resto (un pago anterior o un destino nuevo). La cotización muestra cuánto te queda después.

### Planificar

**Metas y alcancías.** Creá una meta de ahorro o de capital para invertir, con un monto y una fecha opcional. Podés seguir su avance con una alcancía de belo o con tu saldo. Si no sabés cuánto apartar, **Sugerir una primera meta** mira tus gastos esenciales y te propone un monto. También podés ver cuánto rindió cada alcancía. Para mover plata dentro o fuera de una alcancía tenés que usar belo.

<a id="entre-cobros"></a>
**Entre cobros.** Anotá lo que esperás cobrar, lo que tenés que pagar (alquiler, servicios, cuotas) y lo que querés apartar. Milo calcula cuánto te queda libre hasta tu próximo ingreso. Cuando llega un cobro o hacés un pago, lo vinculás y Milo actualiza lo que falta. Desde un compromiso podés pagarlo directamente. Para probarlo en la demo, tocá **Cargar plan de ejemplo**.

**Proyectos.** Para trabajos que cobrás y después repartís, como un anticipo entre varias personas. Escribí el acuerdo (por ejemplo, gastos a devolver, montos fijos y porcentajes), vinculá el cobro de belo y Milo calcula cuánto le toca a cada uno. Desde cada parte podés preparar el pago o marcarla como resuelta. En la demo, **Cargar ejemplo de Valentina** muestra un caso completo.

**Perfiles.** Contale a Milo cómo cobrás: estudio, sueldo con comisiones, sueldo por objetivos, tienda o fondo de la empresa. Cuando llega un ingreso, Milo te sugiere cómo repartirlo entre gastos, reservas y metas.

### Revisar

**Revisar mis movimientos.** Elegí un período o buscá por nombre, referencia o hash. En **Más filtros** podés limitar la búsqueda por moneda o importe. **Ver resumen del período** muestra las entradas, salidas y comisiones. Al abrir un comprobante podés ponerle una categoría (alimentación, transporte, trabajo…) y pedir que Milo la recuerde para esa persona o comercio.

**Pendientes.** Reúne lo que necesita tu atención: pagos esperando aprobación, cobros por recibir, partes de proyectos sin pagar, reintegros que faltan y movimientos sin categoría. Si una operación quedó en el aire, por ejemplo porque se cortó la conexión, aparece acá y podés consultar cómo terminó con **Consultar estado**.

**Cierre de mes.** Compará un mes con el anterior: entradas, salidas, comisiones y gastos por categoría. Podés exportar el detalle para abrirlo en una planilla.

**Registro.** La lista de todas las operaciones que Milo revisó: las que frenó, las que enviaste a aprobar y cómo terminaron. Cada una tiene una explicación en palabras simples, por ejemplo: «Solicitaste aprobación para la transferencia a Ana por 10 USDC. Lo permitieron tus reglas…».

### Ajustes

<a id="reglas"></a>
**Reglas.** Tus límites para que Milo no prepare pagos que no querés.
- **Qué operaciones puede preparar**: Pix, transferencias y conversiones. Podés apagar cualquiera.
- **Por moneda** podés fijar:
  - **Presupuesto del mes**: cuánto podés gastar en total en el mes.
  - **Tope por operación**: el máximo de un solo pago.
  - **Mínimo a conservar**: cuánto tiene que quedar siempre en tu cuenta.

Un campo vacío significa sin límite. Los pagos que esperan aprobación ya cuentan para el presupuesto, así que no podés pasarte enviando varios a la vez.

> **Ejemplo en la demo.** La cuenta tiene 1.000 USDC. Poné un mínimo a conservar de 950 USDC y tratá de transferir 100. Milo lo frena y te dice que podés pagar hasta 50.

<a id="preferencias"></a>
**Preferencias.** Elegí tu moneda preferida para las consultas y revisá o borrá las categorías que le pediste a Milo que recuerde.

## Tus datos

- **Tus saldos y movimientos siempre se consultan en belo.** Milo no guarda una copia propia.
- **Lo que vos anotás** (reglas, metas, planes, categorías y el registro de operaciones) queda guardado para tu cuenta. En la web se guarda en el servidor de Milo, así que lo ves igual desde cualquier computadora. En la app del teléfono queda en el teléfono.
- **El acceso a belo** queda guardado de forma segura en el servidor (web) o en el teléfono (app). El navegador no guarda tus datos.
- **Borrar todo:** en **Conexión**, **Borrar mis datos guardados** elimina lo que Milo guardó de tu cuenta. Tu dinero y tus movimientos en belo no cambian.

## Límites conocidos

- **En la web, las reglas las aplica el servidor de Milo** y no se pueden saltear desde el navegador. En la app del teléfono se aplican en el teléfono. La aprobación en belo sigue siendo obligatoria en todos los casos.
- **Datos entre la web y la app.** La web y la app del teléfono todavía no comparten los datos anotados.
- **No todo lo que hacés en belo está disponible acá.** Los pagos con tarjeta y los servicios que belo no comparte con Milo no aparecen en los movimientos; podés anotarlos a mano en Entre cobros.
