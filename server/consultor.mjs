import Anthropic from '@anthropic-ai/sdk';
import { CONSULTOR_SCHEMA, CONSULTOR_SYSTEM, checkInterpretation, consultorMessage } from '../shared/consultor-llm.mjs';

export class ConsultorError extends Error {
  /** @param {'unavailable' | 'refusal' | 'truncated' | 'invalid'} code */
  constructor(code) {
    super('consultor_' + code);
    this.name = 'ConsultorError';
    this.code = code;
  }
}

/** @param {{ config: { anthropicKey: string, llmModel: string, llmDailyLimit: number }, fetch?: typeof globalThis.fetch, now?: () => Date, onUsage?: (usage: object) => void }} options */
export function createConsultor({ config, fetch, now = () => new Date(), onUsage }) {
  const client = config.anthropicKey
    ? new Anthropic({ apiKey: config.anthropicKey, fetch, timeout: 5000, maxRetries: 0 })
    : null;
  let day = '';
  let used = 0;

  function available() {
    if (!client) return false;
    const today = now().toISOString().slice(0, 10);
    if (day !== today) {
      day = today;
      used = 0;
    }
    return used < config.llmDailyLimit;
  }

  async function ask(input) {
    if (!available()) throw new ConsultorError('unavailable');
    used += 1;
    const response = await client.messages.create({
      model: config.llmModel,
      max_tokens: 1024,
      // Clasificar y responder en una frase no necesita razonamiento extendido; así entra en los 5 s.
      thinking: { type: 'disabled' },
      system: CONSULTOR_SYSTEM,
      messages: [{ role: 'user', content: consultorMessage(input, now()) }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: CONSULTOR_SCHEMA } },
    });
    onUsage?.(response.usage);
    if (response.stop_reason === 'refusal') throw new ConsultorError('refusal');
    if (response.stop_reason === 'max_tokens') throw new ConsultorError('truncated');
    const block = response.content.find((item) => item.type === 'text');
    let raw;
    try {
      raw = JSON.parse(block?.type === 'text' ? block.text : '');
    } catch {
      throw new ConsultorError('invalid');
    }
    const result = checkInterpretation(raw, input);
    if (!result) throw new ConsultorError('invalid');
    return result;
  }

  return { available, ask };
}
