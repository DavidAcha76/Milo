import { Platform } from 'react-native';
import { consultorSummary } from '../../shared/consultor-llm.mjs';
import { api } from './api';

/** @type {Promise<boolean> | null} */
let availability = null;

/** @returns {Promise<boolean>} */
export function claudeAvailable() {
  if (Platform.OS !== 'web') return Promise.resolve(false);
  availability ??= api('/api/consultor').then(
    (result) => result?.available === true,
    () => false,
  );
  return availability;
}

/**
 * Interpreta la pregunta con Claude. Devuelve null ante cualquier falla, así el consultor usa palabras clave.
 * @param {string} question
 * @param {{ rules: any, decisions: any[], book: { preferences: { currency?: string } } }} settings
 * @param {AbortSignal} signal
 */
export async function askClaude(question, settings, signal) {
  if (!(await claudeAvailable())) return null;
  try {
    const result = await api('/api/consultor', {
      method: 'POST',
      signal,
      body: {
        question,
        rules: settings.rules,
        decisions: settings.decisions.slice(0, 30),
        summary: consultorSummary(settings.rules, settings.decisions),
        currency: settings.book.preferences.currency || undefined,
      },
    });
    return result && typeof result.filter === 'object' ? result : null;
  } catch (error) {
    if (error?.status === 503) availability = Promise.resolve(false);
    return null;
  }
}
