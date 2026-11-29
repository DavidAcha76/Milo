import { useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initialSettings, settingsFrom } from '../shared/praxis-settings.mjs';
import { api } from './belo/api';
import { approvalFromSaved, approvalSummary, loadStoredApproval, storeApproval } from './belo/approval';
import { takeLegacyBrowserData } from './belo/localData';

const demoKey = 'praxis.belo.annotations.demo';
const routeAliasPrefix = 'praxis.belo.route.';
const routeText = (route) => JSON.stringify([route.currency, route.network, route.address, route.memo ?? '']);
const sha256 = (text) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);

async function accountKeyFor(routes) {
  if (!routes.length) return null;
  const aliases = await Promise.all(routes.map(async (route) => routeAliasPrefix + (await sha256(routeText(route)))));
  let key = null;
  try {
    const votes = new Map();
    for (const [, value] of await AsyncStorage.multiGet(aliases))
      if (value) votes.set(value, (votes.get(value) ?? 0) + 1);
    key = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  } catch {
    key = null;
  }
  key ??= 'praxis.belo.annotations.' + (await sha256(routes.map(routeText).sort().join('\n')));
  await AsyncStorage.multiSet(aliases.map((alias) => [alias, key])).catch(() => {});
  return key;
}

async function readLocal(key, fallback) {
  if (!key) return fallback;
  const contents = await AsyncStorage.getItem(key);
  if (contents === null) return initialSettings();
  try {
    return settingsFrom(JSON.parse(contents));
  } catch {
    throw new Error('Praxis no pudo leer los planes y límites guardados de esta cuenta.');
  }
}

let localWrites = Promise.resolve();

export function useSettings({ client, active, onError }) {
  const remote = !!client.remote;
  const [settings, setSettings] = useState(initialSettings);
  const [ready, setReady] = useState(false);
  const [known, setKnown] = useState(false);
  const settingsRef = useRef(settings);
  const keyRef = useRef(null);
  const version = useRef(0);
  const restoring = useRef(null);
  const remoteWrites = useRef(Promise.resolve());

  function apply(next) {
    settingsRef.current = next;
    if (active.current) setSettings(next);
  }

  async function loadRemote() {
    try {
      const body = await api('/api/settings');
      version.current = body.version;
      keyRef.current = 'remote';
      apply(settingsFrom(body.data));
      if (active.current) setKnown(true);
      if (body.version === 0) await importLegacy();
    } catch (error) {
      if (error?.code !== 'account_unknown') throw error;
      keyRef.current = null;
      if (active.current) setKnown(false);
    }
  }

  async function importLegacy() {
    const legacy = await takeLegacyBrowserData().catch(() => null);
    if (!legacy) return;
    if (legacy.data) {
      const imported = settingsFrom({ ...legacy.data, decisions: [] });
      const saved = await api('/api/settings', { method: 'PUT', body: { data: imported, version: version.current } });
      version.current = saved.version;
      apply(settingsFrom(saved.data));
    }
    await legacy.discard();
  }

  async function writeRemote(update) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = settingsRef.current;
      const next = await update(current);
      if (next === current) return current;
      try {
        const saved = await api('/api/settings', { method: 'PUT', body: { data: next, version: version.current } });
        version.current = saved.version;
        apply(settingsFrom(saved.data));
        return settingsRef.current;
      } catch (error) {
        if (error?.code !== 'conflict') throw error;
        version.current = error.body.version;
        apply(settingsFrom(error.body.data));
      }
    }
    throw new Error('Tus datos cambiaron en otra pestaña. Volvé a intentar.');
  }

  function persist(update, { confirmation = false } = {}) {
    if (remote) {
      const operation = remoteWrites.current.then(async () => {
        await restoring.current;
        if (!keyRef.current)
          throw new Error(
            'Praxis todavía no identificó tu cuenta para guardar tus datos. Abrí Recibir cripto para reintentar.',
          );
        return writeRemote(update);
      });
      remoteWrites.current = operation.catch(() => {});
      return operation;
    }
    const operation = localWrites.then(async () => {
      await restoring.current;
      const key = keyRef.current;
      if (confirmation && client.live && !key) {
        throw new Error(
          'Praxis todavía no identificó tu cuenta para leer tus reglas. Abrí Recibir cripto para reintentar.',
        );
      }
      const current = await readLocal(key, settingsRef.current);
      const next = await update(current);
      if (key && next !== current) await AsyncStorage.setItem(key, JSON.stringify(next));
      apply(next);
      return next;
    });
    localWrites = operation.catch(() => {});
    return operation;
  }

  function restoreLocal(key) {
    if (!key || keyRef.current) return restoring.current;
    keyRef.current = key;
    restoring.current = (async () => {
      try {
        apply(await readLocal(key, settingsRef.current));
        if (active.current) setKnown(true);
      } catch (error) {
        onError(error.message);
      }
    })();
    return restoring.current;
  }

  return {
    remote,
    settings,
    settingsRef,
    ready,
    known,
    persist,
    async read() {
      await restoring.current;
      return remote ? settingsRef.current : readLocal(keyRef.current, settingsRef.current);
    },
    async boot() {
      try {
        if (remote) {
          restoring.current = loadRemote().catch((error) => onError(error.message));
          await restoring.current;
        } else if (!client.live) {
          await restoreLocal(demoKey);
        }
      } finally {
        if (active.current) setReady(true);
      }
    },
    async identify(routes) {
      if (remote) {
        if (!keyRef.current) {
          restoring.current = loadRemote().catch((error) => onError(error.message));
          await restoring.current;
        }
        return;
      }
      if (client.live && !keyRef.current && routes.length) await restoreLocal(await accountKeyFor(routes));
    },
    reload() {
      if (!remote || !keyRef.current) return Promise.resolve();
      return api('/api/settings')
        .then((body) => {
          version.current = body.version;
          apply(settingsFrom(body.data));
        })
        .catch(() => {});
    },
    async loadTracker() {
      if (!client.live) return null;
      if (remote) return approvalFromSaved(settingsRef.current.approval);
      return keyRef.current ? loadStoredApproval(keyRef.current).catch(() => null) : null;
    },
    saveTracker(tracker) {
      if (!client.live || !keyRef.current) return Promise.resolve();
      if (remote) return persist((current) => ({ ...current, approval: approvalSummary(tracker) }));
      return storeApproval(keyRef.current, tracker);
    },
  };
}
