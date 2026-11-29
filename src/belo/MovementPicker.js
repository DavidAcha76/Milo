import { useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '../ui';
import { Entry, Note, Panel, displayAsset, statusText } from './components';
import { movementValue } from '../../shared/praxis-plans.mjs';

export function MovementPicker({ title, rows, onPick, selected, label = 'Elegir comprobante', limit = 12 }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const needle = search.trim().toLowerCase();
  const matches = rows.filter(
    (row) =>
      !needle || [row.who, row.id, row.amount, row.receipt?.bankReference].join(' ').toLowerCase().includes(needle),
  );
  return (
    <Panel title={title}>
      {rows.length > 4 && (
        <Entry label="Filtrar por nombre, importe o referencia" value={search} onChange={setSearch} />
      )}
      {!matches.length && <Note>Este período no tiene comprobantes que coincidan.</Note>}
      {matches.slice(0, limit * page).map((movement) => {
        const { amount, currency } = movementValue(movement);
        return (
          <View key={movement.id} style={{ gap: 5 }}>
            <T weight="bold">
              {movement.who || 'Movimiento de belo'} ·{' '}
              {(amount ?? 'Importe sin confirmar') + ' ' + displayAsset(currency)}
            </T>
            <Note>
              {statusText(movement.status, movement.approval)}
              {movement.date ? ' · ' + new Date(movement.date).toLocaleDateString('es') : ''}
            </Note>
            <Button tone={selected === movement.id ? 'light' : 'outline'} small onPress={() => onPick(movement)}>
              {selected === movement.id ? 'Seleccionado' : label}
            </Button>
          </View>
        );
      })}
      {matches.length > limit * page && (
        <Button tone="outline" small onPress={() => setPage(page + 1)}>
          Ver más comprobantes
        </Button>
      )}
    </Panel>
  );
}
