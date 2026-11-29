import { bookFrom } from './praxis-plans.mjs';
import { decisionsFrom, rulesFrom } from './praxis-rules.mjs';

export const MAX_SETTINGS_BYTES = 512 * 1024;

export function initialSettings() {
  return {
    tags: {},
    merchantRules: {},
    goals: [],
    incomePattern: '',
    coverageConfirmed: false,
    book: bookFrom(),
    rules: rulesFrom(),
    decisions: [],
    approval: null,
  };
}

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function approvalFrom(value) {
  if (!isObject(value) || typeof value.id !== 'string' || !value.id) return null;
  const text = (field) => (typeof value[field] === 'string' ? value[field] : null);
  return {
    id: value.id,
    tool: text('tool'),
    status: text('status'),
    link: text('link'),
    approvalExpiresAt: text('approvalExpiresAt'),
  };
}

export function settingsFrom(stored) {
  if (stored == null) return initialSettings();
  if (
    !isObject(stored) ||
    (stored.decisions !== undefined && !Array.isArray(stored.decisions)) ||
    (stored.rules !== undefined && !isObject(stored.rules)) ||
    (stored.tags !== undefined && !isObject(stored.tags)) ||
    (stored.merchantRules !== undefined && !isObject(stored.merchantRules)) ||
    (stored.goals !== undefined && !Array.isArray(stored.goals))
  ) {
    throw new Error('Praxis no pudo leer los planes y límites guardados de esta cuenta.');
  }
  return {
    ...initialSettings(),
    ...stored,
    book: bookFrom(stored.book),
    rules: rulesFrom(stored.rules),
    decisions: decisionsFrom(stored.decisions),
    approval: approvalFrom(stored.approval),
  };
}
