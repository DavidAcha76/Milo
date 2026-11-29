import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { approvalLink } from '../../shared/belo-actions.mjs';

const confirmationTools = new Set(['confirm_transfer','confirm_pix_payout','confirm_swap']);
const restorable = new Set(['awaiting_approval','pending','unknown']);

function approvalKey(accountKey) {
  return accountKey + '.approval';
}

export async function loadApproval(accountKey) {
  const key = approvalKey(accountKey);
  const value = Platform.OS === 'web' ? sessionStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!value) return null;
  try {
    const saved = JSON.parse(value);
    if (typeof saved.id !== 'string' || !saved.id || !restorable.has(saved.status)) return null;
    const tool = confirmationTools.has(saved.tool) ? saved.tool : null;
    const approvedUntil = Date.parse(saved.approvalExpiresAt);
    return { ...saved, tool, link:tool && !(approvedUntil <= Date.now()) ? approvalLink(saved.link) : null };
  } catch {
    return null;
  }
}

export async function saveApproval(accountKey, tracker) {
  const key = approvalKey(accountKey);
  if (!tracker || !restorable.has(tracker.status)) {
    if (Platform.OS === 'web') sessionStorage.removeItem(key);
    else await SecureStore.deleteItemAsync(key);
    return;
  }
  const value = JSON.stringify({
    id:tracker.id, tool:tracker.tool, status:tracker.status,
    link:approvalLink(tracker.link), approvalExpiresAt:tracker.approvalExpiresAt,
  });
  if (Platform.OS === 'web') sessionStorage.setItem(key,value);
  else await SecureStore.setItemAsync(key,value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
}
