import * as SecureStore from 'expo-secure-store';
import { approvalLink } from '../../shared/belo-actions.mjs';

const confirmationTools = new Set(['confirm_transfer', 'confirm_pix_payout', 'confirm_swap']);
const restorable = new Set(['awaiting_approval', 'pending', 'unknown']);

export function approvalSummary(tracker) {
  if (!tracker?.id || !restorable.has(tracker.status)) return null;
  return {
    id: tracker.id,
    tool: tracker.tool ?? null,
    status: tracker.status,
    link: approvalLink(tracker.link),
    approvalExpiresAt: tracker.approvalExpiresAt ?? null,
  };
}

export function approvalFromSaved(saved) {
  if (!saved || typeof saved.id !== 'string' || !saved.id || !restorable.has(saved.status)) return null;
  const tool = confirmationTools.has(saved.tool) ? saved.tool : null;
  const approvedUntil = Date.parse(saved.approvalExpiresAt);
  return { ...saved, tool, link: tool && !(approvedUntil <= Date.now()) ? approvalLink(saved.link) : null };
}

const keyFor = (accountKey) => accountKey + '.approval';

export async function loadStoredApproval(accountKey) {
  const value = await SecureStore.getItemAsync(keyFor(accountKey));
  if (!value) return null;
  try {
    return approvalFromSaved(JSON.parse(value));
  } catch {
    return null;
  }
}

export async function storeApproval(accountKey, tracker) {
  const summary = approvalSummary(tracker);
  if (!summary) return SecureStore.deleteItemAsync(keyFor(accountKey));
  return SecureStore.setItemAsync(keyFor(accountKey), JSON.stringify(summary), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}
