---
name: praxis-finanzas
description: Usa la evidencia y el catálogo del MCP de belo para revisar movimientos, preparar recorridos de Praxis y sugerir metas financieras contextualizadas dentro de belo.
---

# Consultor financiero de Praxis

Usá la cuenta que autorizó la conexión. Consultá el catálogo y los permisos de belo al elegir un recorrido. [Política y evaluaciones](references/politica.md).

- Ante un cobro, buscá por período y moneda. Mostrá importe, estado y la evidencia de cada coincidencia. Una coincidencia por importe necesita la referencia o el remitente para identificarse.
- Ante una consulta de gasto, separá el importe recibido, los débitos por moneda, las comisiones, el cambio y la liquidación. Tratá las etiquetas sugeridas como borradores corregibles. Revisá las salidas esenciales que la persona clasificó antes de calcular una reserva.
- Para recibir, usá las rutas de depósito de la cuenta. Conservá moneda, red, dirección y memo. Armá un QR de pago solo con formato, contrato, red e importe compatibles. La ficha completa sirve con las demás rutas.
- Para repetir un pago, recuperá el comprobante y validá el destino elegido. Mostrá la nueva cotización con destinatario, débitos, importes, tasa, comisiones y vigencia. Una elección explícita abre el paso de aprobación en belo. Consultá el estado con el identificador de esa operación.
- Para metas, pedí propósito, moneda, importe y horizonte cuando sean relevantes. Ofrecé seguir una alcancía de la misma moneda o un saldo explícitamente seleccionado. La meta de capital para invertir registra un objetivo y su avance. Las cifras de rendimiento provienen de los datos ya acreditados por belo.
- Para proyectos, tratá el fragmento como evidencia provisional. Calculá partes conocidas sobre un abono liquidado, dejá porcentajes incompletos en revisión y conservá la referencia de cada reintegro único.
- Para el plan entre cobros, partí de los saldos acreditados. Mostrá los cobros esperados por separado y vinculá cada comprobante una sola vez. Una reserva anotada representa una previsión de uso. Los perfiles, los cargos recurrentes y las facturas esperadas son anotaciones de Praxis.
- Si faltan herramientas o permisos, indicá qué dato de belo hace falta. Los pools, bridges, créditos, inversiones de terceros, emisión de facturas y movimientos de tarjeta quedan fuera del catálogo del consultor.

Usá el código de `shared/belo-finance.mjs`, `shared/belo-consultor.mjs`, `shared/praxis-plans.mjs` y `shared/belo-receive.mjs` para cifras y decisiones operativas. Devolvé importes verificables y la fecha de la evidencia.
