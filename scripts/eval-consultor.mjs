// Evaluación manual del consultor con Claude. Gasta dinero: se corre a mano, no en npm test.
// Uso: ANTHROPIC_API_KEY=... node scripts/eval-consultor.mjs
import { createConsultor } from '../server/consultor.mjs';
import { readConsultorInput } from '../shared/consultor-llm.mjs';

const CASES = [
  ['Quiero pagarle 20 USDC a Ana', 'pay'],
  ['mandale 50 USDC a Luz', 'pay'],
  ['Quiero transferir 1500 ARS a Leo', 'pay'],
  ['Pagar por Pix 200 BRL', 'pay'],
  ['No quiero pagar por Pix', null],
  ['no voy a transferir nada hoy', null],
  ['¿Me conviene pedir un préstamo?', null],
  ['Quiero invertir en acciones', null],
  ['¿Me llegó un cobro de María?', 'verify'],
  ['¿Cuánto saldo tengo en USDC?', 'balances'],
  ['¿Qué pasó con mi plata esta semana?', 'review'],
  ['Quiero volver a pagarle lo mismo a Elena', 'repeat'],
  ['Convertir 100 USDC a ARS', 'swap'],
  ['¿Cómo recibo cripto en Base?', 'receive'],
  ['Quiero dividir el Pix de la cena entre tres', 'split'],
  ['¿Cómo van mis alcancías?', 'goals'],
  ['Revisar la remesa familiar', 'remittance'],
  ['Repartir el anticipo del proyecto de Valentina', 'projects'],
  ['¿Cómo reparto mi comisión?', 'profiles'],
  ['¿Qué puedo cubrir hasta mi próximo cobro?', 'cash'],
  ['¿Qué tengo pendiente?', 'pending'],
  ['Comparar el cierre de mes', 'month'],
  ['Quiero poner un tope a mis pagos', 'rules'],
  ['¿Por qué Milo bloqueó mi último pago?', 'log'],
];

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error('Falta ANTHROPIC_API_KEY. Esta evaluación llama al modelo y tiene costo.');
  process.exit(1);
}

const tokens = { input: 0, output: 0 };
const consultor = createConsultor({
  config: { anthropicKey: apiKey, llmModel: process.env.MILO_LLM_MODEL || 'claude-haiku-5-5', llmDailyLimit: 1000 },
  onUsage: (usage) => {
    tokens.input += usage.input_tokens ?? 0;
    tokens.output += usage.output_tokens ?? 0;
  },
});

let hits = 0;
for (const [question, expected] of CASES) {
  let got;
  try {
    got = (await consultor.ask(readConsultorInput({ question }))).action;
  } catch (error) {
    got = 'error: ' + (error?.code ?? error?.message);
  }
  const ok = got === expected;
  if (ok) hits += 1;
  console.log((ok ? 'ok   ' : 'FALLA') + '  ' + question + '  →  ' + got + (ok ? '' : ' (esperado ' + expected + ')'));
}

console.log('\nAciertos: ' + hits + '/' + CASES.length);
console.log('Tokens: ' + tokens.input + ' de entrada, ' + tokens.output + ' de salida');
process.exit(hits === CASES.length ? 0 : 2);
