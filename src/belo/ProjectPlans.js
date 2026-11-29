import { useState } from 'react';
import { View } from 'react-native';
import { Button, C, T } from '../ui';
import { Choices, Entry, Note, Panel, line } from './components';
import { moneyText, Receipt } from './MovementViews';
import { newId } from './Plans';
import { MovementPicker } from './MovementPicker';
import {
  attachProjectIncome,
  interpretProject,
  partStatus,
  projectPreview,
  projectTypes,
  validateParts,
} from '../../shared/praxis-plans.mjs';

const example =
  'Del anticipo devuelve 120 a Ana por el equipo, deja 180 para producción y del resto paga 60 % a Luz y 40 % a Leo';
const statuses = {
  open: 'Por pagar',
  pending: 'En revisión',
  paid: 'Pagado en belo',
  external: 'Marcado por vos',
  unfunded: 'Sin cobertura',
  assigned: 'Asignación de producción',
};
const fresh = () => ({ type: 'refund', name: '', value: '', reason: '' });

export default function ProjectPlans({ book, movements, mutate, onMovement, inspectMovement, pay, busy, ready }) {
  const [projectId, setProjectId] = useState('');
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USDC');
  const [text, setText] = useState('');
  const [tokens, setTokens] = useState([]);
  const [pending, setPending] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [sharesPending, setSharesPending] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [preview, setPreview] = useState(null);
  const project = book.projects.find((row) => row.id === projectId);
  const select = (id) => {
    setProjectId(id);
    setPreview(null);
    setReceipt(null);
  };
  const used = new Set(book.projects.flatMap((row) => row.allocations.map((item) => item.sourceId)));
  const eligible = movements.filter(
    (row) => row.kind === 'in' && row.status === 'success' && row.currency === project?.currency && !used.has(row.id),
  );
  function loadDraft(row) {
    setEditing(row?.id ?? null);
    setName(row?.name ?? '');
    setCurrency(row?.currency ?? 'USDC');
    setText('');
    setTokens(row?.parts ?? []);
    setPending([]);
    setPrompt('');
    setSharesPending(row?.sharesPending ?? false);
  }
  function save() {
    const id = editing || newId();
    return mutate((current) => {
      const parts = validateParts(tokens);
      const label = name.trim();
      const code = currency.trim();
      if (!label || label.length > 70 || !/^[A-Z][A-Za-z0-9.]{1,11}$/.test(code))
        throw new Error('Indica nombre y moneda del proyecto.');
      const prior = current.projects.find((row) => row.id === id);
      if (prior?.allocations.length && prior.currency !== code)
        throw new Error('Conservá la moneda de los abonos ya vinculados.');
      if (!prior && current.projects.length >= 50) throw new Error('Llegaste al límite de acuerdos.');
      const next = { id, name: label, currency: code, parts, sharesPending, allocations: prior?.allocations ?? [] };
      return { ...current, projects: [next, ...current.projects.filter((row) => row.id !== id)] };
    }).then((ok) => {
      if (ok) {
        select(id);
        loadDraft(null);
      }
    });
  }
  const setPart = (index, fields) =>
    setTokens((parts) => parts.map((row, i) => (i === index ? { ...row, ...fields } : row)));
  const choose = (row) =>
    inspectMovement(row).then((movement) => {
      if (movement) setPreview({ movement, value: projectPreview(project, movement) });
    });
  const showPart = (part, allocation) => {
    const ref = { type: 'project', projectId: project.id, sourceId: allocation.sourceId, partId: part.id };
    const reconciledElsewhere =
      part.type === 'refund' &&
      project.allocations.some(
        (a) =>
          a.sourceId !== allocation.sourceId &&
          a.parts.some((item) => item.id === part.id && ['paid', 'external', 'pending'].includes(item.status)),
      );
    return (
      <View key={part.id} style={{ gap: 5, paddingBottom: 8, borderBottomWidth: 1, borderColor: C.line }}>
        <T weight="bold">
          {part.name} · {moneyText(part.amount, allocation.currency)}
        </T>
        <Note>
          {part.reason || projectTypes[part.type]} ·{' '}
          {reconciledElsewhere && part.status === 'open' ? 'Ya registrado en otro abono' : statuses[part.status]}
        </Note>
        <View style={line}>
          {part.status === 'open' && !reconciledElsewhere && (
            <>
              <Button
                small
                disabled={!ready || busy}
                onPress={() =>
                  pay({
                    kind: 'transfer',
                    amount: part.amount,
                    currency: allocation.currency,
                    label: part.name,
                    contactName: part.name,
                    context: { ref, amount: part.amount, currency: allocation.currency, label: part.name },
                  })
                }
              >
                Preparar pago a {part.name}
              </Button>
              <Button
                small
                tone="outline"
                disabled={!ready || busy}
                onPress={() => mutate((current) => partStatus(current, ref, 'external'))}
              >
                Registrar como ya resuelto
              </Button>
            </>
          )}
          {part.movementId && (
            <Button small tone="outline" onPress={() => inspectMovement({ id: part.movementId }).then(setReceipt)}>
              Ver comprobante
            </Button>
          )}
        </View>
      </View>
    );
  };
  return (
    <View style={{ gap: 14 }}>
      <Panel
        title="Proyectos y anticipos"
        hint="Guardá un acuerdo por proyecto. Cada abono conserva los importes y partes confirmados en su momento."
      >
        <Choices items={book.projects.map((row) => [row.id, row.name])} value={projectId} onChange={select} />
        {project && (
          <Button small tone="outline" onPress={() => loadDraft(project)}>
            Editar acuerdo guardado
          </Button>
        )}
      </Panel>
      {project && (
        <>
          <MovementPicker
            title={'Abono para ' + project.name}
            rows={eligible}
            selected={preview?.movement.id}
            onPick={choose}
          />
          {preview && (
            <Panel title="Revisar el reparto">
              {preview.value.parts.map((part) => (
                <Note key={part.id}>
                  {part.name} · {moneyText(part.amount, preview.value.currency)} · {statuses[part.status]}
                </Note>
              ))}
              {preview.value.reviewShares && (
                <Note>
                  Confirmá porcentajes únicos que sumen 100 % para repartir el resto. Las partes conocidas se pueden
                  registrar.
                </Note>
              )}
              <Note>Importe sin asignar · {moneyText(preview.value.surplus, preview.value.currency)}</Note>
              <Button
                disabled={!ready || busy}
                onPress={() =>
                  onMovement(preview.movement, (current, movement) =>
                    attachProjectIncome(current, project.id, movement),
                  ).then((ok) => {
                    if (ok) setPreview(null);
                  })
                }
              >
                Confirmar reparto del abono
              </Button>
            </Panel>
          )}
          {project.allocations.map((allocation) => (
            <Panel key={allocation.sourceId} title={'Anticipo ' + moneyText(allocation.amount, allocation.currency)}>
              {allocation.parts.map((part) => showPart(part, allocation))}
              <Note>Importe sin asignar · {moneyText(allocation.surplus, allocation.currency)}</Note>
            </Panel>
          ))}
          {receipt && (
            <Panel title="Comprobante de belo">
              <Receipt movement={receipt} />
            </Panel>
          )}
        </>
      )}
      <Panel title={editing ? 'Editar el acuerdo' : 'Nuevo acuerdo'}>
        <Entry label="Nombre del proyecto" value={name} onChange={setName} />
        <Entry label="Moneda del acuerdo" value={currency} onChange={setCurrency} />
        <Entry
          label="Fragmento del acuerdo (opcional)"
          value={text}
          onChange={setText}
          multiline
          placeholder="Del anticipo devuelve 120 a Ana por el equipo…"
        />
        <View style={line}>
          <Button
            small
            tone="outline"
            onPress={() => {
              setName('Producción de Valentina');
              setCurrency('USDC');
              setText(example);
            }}
          >
            Cargar ejemplo de Valentina
          </Button>
          <Button
            small
            tone="outline"
            disabled={!text.trim() || tokens.length > 0}
            onPress={() => {
              const result = interpretProject(text);
              if (result.currencies.some((code) => code.toUpperCase() !== currency.trim().toUpperCase())) {
                setPrompt('El texto contiene otra moneda. Revisá el fragmento o ingresá las partes manualmente.');
                return;
              }
              setTokens(result.entries);
              setPending(result.pending);
              setSharesPending(result.pending.length > 0);
              setPrompt('Verificá cada parte antes de guardar.');
            }}
          >
            Interpretar fragmento
          </Button>
        </View>
        {prompt ? <Note>{prompt}</Note> : null}
        {pending.length > 0 && <Note>Quedó por interpretar · {pending.join(' · ')}</Note>}
        {sharesPending && (
          <View style={line}>
            <Note>Porcentajes pendientes de revisión.</Note>
            <Button small tone="outline" onPress={() => setSharesPending(false)}>
              Confirmar porcentajes revisados
            </Button>
          </View>
        )}
        {tokens.map((part, i) => (
          <View key={i} style={{ gap: 6, paddingTop: 10, borderTopWidth: 1, borderColor: C.line }}>
            <Choices items={Object.entries(projectTypes)} value={part.type} onChange={(type) => setPart(i, { type })} />
            {part.type !== 'production' && (
              <Entry label={'Beneficiario ' + (i + 1)} value={part.name} onChange={(name) => setPart(i, { name })} />
            )}
            {part.type === 'refund' && (
              <Entry label={'Concepto ' + (i + 1)} value={part.reason} onChange={(reason) => setPart(i, { reason })} />
            )}
            <Entry
              label={(part.type === 'share' ? 'Porcentaje ' : 'Importe ') + (i + 1)}
              keyboardType="decimal-pad"
              value={part.value}
              onChange={(value) => setPart(i, { value })}
            />
            <Button small tone="ghost" onPress={() => setTokens(tokens.filter((_, index) => index !== i))}>
              Quitar parte {i + 1}
            </Button>
          </View>
        ))}
        <View style={line}>
          <Button small tone="outline" disabled={tokens.length >= 40} onPress={() => setTokens([...tokens, fresh()])}>
            Agregar parte
          </Button>
          <Button disabled={!ready || busy || !tokens.length || !name.trim()} onPress={save}>
            Guardar acuerdo
          </Button>
          {editing && (
            <Button tone="ghost" onPress={() => loadDraft(null)}>
              Nuevo acuerdo
            </Button>
          )}
        </View>
      </Panel>
    </View>
  );
}
