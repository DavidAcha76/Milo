import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const DEMO_KEYS = ['praxis.belo.annotations.demo', 'praxis.demo.belo.ledger'];

export async function forgetLocalData() {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('praxis.'));
  if (Platform.OS !== 'web') {
    await Promise.all(
      keys
        .filter((key) => key.startsWith('praxis.belo.annotations.'))
        .map((key) => SecureStore.deleteItemAsync(key + '.approval').catch(() => {})),
    );
  }
  await AsyncStorage.multiRemove(keys);
}

export async function forgetDemoData() {
  await AsyncStorage.multiRemove(DEMO_KEYS);
}

export async function takeLegacyBrowserData() {
  const keys = (await AsyncStorage.getAllKeys()).filter(
    (key) => key.startsWith('praxis.belo.') && !DEMO_KEYS.includes(key),
  );
  const accounts = keys.filter((key) => key.startsWith('praxis.belo.annotations.'));
  let data = null;
  if (accounts.length === 1) {
    try {
      data = JSON.parse((await AsyncStorage.getItem(accounts[0])) ?? 'null');
    } catch {
      data = null;
    }
  }
  return { data, discard: () => AsyncStorage.multiRemove(keys) };
}
