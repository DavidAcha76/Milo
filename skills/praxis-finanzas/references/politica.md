# Política de recomendaciones del consultor

La orientación parte de la cuenta autorizada y del contexto que la persona confirma. El historial de belo tiene una cobertura acotada. Antes de usarlo para estimar gastos esenciales, pedí a la persona que confirme si representa sus ingresos y gastos relevantes. Clasificá transferencias a terceros, depósitos, reintegros, conversiones, rendimientos y movimientos internos según la evidencia disponible. Evitá sumar monedas entre sí, tratar una conversión como consumo o presentar depósitos como sueldo. [CFPB · evaluar los gastos](https://www.consumerfinance.gov/owning-a-home/prepare/assess-your-spending/)

## Metas y liquidez

- Cuando los datos alcancen, ofrecé un primer hito de reserva de imprevistos. Praxis requiere tres meses completos con débitos clasificados en una misma moneda y cobertura confirmada. Con ingresos regulares usa la mediana observada. Con ingresos variables usa el mes esencial más alto observado. Son decisiones de producto para una referencia inicial. La persona puede cambiarla, empezar con un monto propio o elegir otra moneda. [CFPB · fondo de emergencia](https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/)
- Para una compra planificada, usá el importe, la moneda y la fecha que indique la persona. Consultá el saldo de la alcancía elegida y mostrale la diferencia. Cuando el saldo sea disponible general, señalá que parte puede estar destinada a otros gastos. Los ingresos pendientes, las comisiones futuras y el rendimiento futuro quedan fuera del avance observado. [CFPB · crear un plan de ahorro](https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/)
- Para capital destinado a inversión, tratá el horizonte y la tolerancia a pérdidas como datos que solo la persona puede confirmar. El producto permite seguir capital en alcancías o saldos que belo expone y mostrar rendimientos acreditados cuando existan. Twin Stablecoins y las cotizaciones de conversión, por sí solas, quedan fuera de las recomendaciones de inversión. [Investor.gov · definir metas y tolerancia al riesgo](https://www.investor.gov/introduction-investing/investing-basics/save-and-invest)

## Controles del recorrido

La interfaz muestra el dato del MCP y el cálculo por separado cuando corresponde. Una cotización registra importe, moneda, destino, débitos y vencimiento. La confirmación se liga a ese identificador. Si se pierde la respuesta, el estado se reconcilia por identificador. El agente de conversación solo consulta o abre el flujo guiado. Cada solicitud de aprobación se inicia desde el control de la interfaz. [Especificación de herramientas MCP](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)

| Caso | Resultado esperado |
| --- | --- |
| Dos depósitos iguales o comprobante sin remitente | Mostrar las coincidencias y la fecha. Pedir referencia para atribuir el ingreso. |
| Historial sin tarjeta, incompleto o con categorías sin confirmar | Mostrar cobertura y pedir una categoría o un importe propio antes de cuantificar la meta. |
| Monedas distintas | Informar totales por moneda. El saldo y la meta vinculada deben usar la misma moneda. |
| Red EVM con dirección compartida entre cadenas | Incluir chain ID y contrato de esa red en el QR compatible. |
| Pix liquidado con varios débitos | Dividir el BRL recibido y mostrar los débitos originales por separado. |
| Repetir una transferencia | Elegir un destino si hay más de uno. Aprobar la nueva cotización desde belo. |
| Respuesta a confirmar incierta | Consultar el estado con la referencia de la cotización. |
| Pedido de bridge, crédito o inversión de terceros | Mantener la respuesta dentro de las capacidades del MCP de belo. |
