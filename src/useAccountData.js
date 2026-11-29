import { useCallback, useEffect, useRef, useState } from 'react';
import { rows } from '../shared/belo-consultor.mjs';
import { codeOf } from './belo/Goals';

const balanceError = 'belo devolvió saldos que Praxis no pudo leer. Volvé a consultar.';
const vaultError = 'belo devolvió alcancías que Praxis no pudo leer. Volvé a consultar.';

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
