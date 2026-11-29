import { useCallback, useEffect, useRef, useState } from 'react';
import { range, readHistory, rows } from '../shared/belo-consultor.mjs';
import { codeOf } from './belo/Goals';

const balanceError = 'belo devolvió saldos que Milo no pudo leer. Volvé a consultar.';
const vaultError = 'belo devolvió alcancías que Milo no pudo leer. Volvé a consultar.';

export function useAccountData(client) {
  const [state, setState] = useState(null);
  const pending = useRef(null);
  const current = useRef(client);
  current.current = client;

  const refresh = useCallback(() => {
    if (!client) return Promise.resolve(null);
    if (pending.current?.client === client) return pending.current.promise;
    const promise = Promise.allSettled([
      client
        .call('get_balances')
        .then((value) => rows(value, ['balances', 'currencies', 'items'], balanceError).filter(codeOf)),
      client
        .call('list_vaults')
        .then((value) => rows(value, ['vaults', 'items'], vaultError).filter((vault) => vault.id)),
    ])
      .then(([balances, vaults]) => {
        const next = {
          client,
          balances: balances.status === 'fulfilled' ? balances.value : [],
          vaults: vaults.status === 'fulfilled' ? vaults.value : null,
          balanceError: balances.status === 'rejected' ? balances.reason : null,
          vaultError: vaults.status === 'rejected' ? vaults.reason : null,
        };
        if (current.current === client) setState(next);
        return next;
      })
      .finally(() => {
        if (pending.current?.promise === promise) pending.current = null;
      });
    pending.current = { client, promise };
    return promise;
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const data = client && state?.client === client ? state : null;
  return {
    balances: data?.balances ?? [],
    vaults: data?.vaults ?? null,
    error: !!data?.balanceError,
    loading: !!client && !data,
    refresh,
  };
}

export function useAccountActivity(client) {
  const [snapshot, setSnapshot] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!client) {
      setSnapshot(null);
      return;
    }
    let active = true;
    readHistory(client, range(7)).then(
      (history) => active && setSnapshot({ client, revision, history }),
      () => active && setSnapshot({ client, revision, error: true }),
    );
    return () => {
      active = false;
    };
  }, [client, revision]);
  const current = client && snapshot?.client === client ? snapshot : null;
  return {
    movements: current?.history?.movements ?? [],
    movementsTruncated: !!current?.history?.truncated,
    movementsError: !!current?.error,
    movementsLoading: !!client && current?.revision !== revision,
    onRefreshMovements: () => setRevision((value) => value + 1),
  };
}
