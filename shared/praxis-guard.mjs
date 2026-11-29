import { quoteFrom, rows, unwrap } from './belo-consultor.mjs';
import { amountParts, currencyCode, decimalMinor, fromMinor, plainAmount } from './belo-finance.mjs';
import { cashPlan, reserveOperation } from './praxis-plans.mjs';
import {
  checkOperation,
  decisionEntry,
  decisionStatus,
  monthSpent,
  pendingDebits,
  recordDecision,
  settleBalances,
  updateDecision,
} from './praxis-rules.mjs';

const previews = { preview_transfer: 'transfer', preview_pix_payout: 'pix', preview_swap: 'swap' };
const confirms = { confirm_transfer: 'transfer', confirm_pix_payout: 'pix', confirm_swap: 'swap' };
const balanceError = 'belo devolvió saldos que Praxis no pudo leer. Volvé a consultar.';
function blocked(message) {
  const error = new Error(message);
  error.name = 'PraxisBlocked';
  return error;
}

export function guardClient(client, store) {
  const quotes = new Map();
  const settling = new Set();

  async function readBalances() {
    return rows(await client.call('get_balances'), ['balances', 'currencies', 'items'], balanceError);
  }

  function verdictFor(quote, balances, { rules, decisions, book }, now) {
    let reserved = quote.reserved;
    if (quote.context?.ref.type === 'commitment') {
      const commitments = book.commitments.filter((row) => row.id !== quote.context.ref.id);
      const plan = cashPlan({ ...book, commitments }, balances, now);
      reserved = Object.fromEntries(
        plan.breakdown.map((row) => [row.currency, fromMinor(decimalMinor(row.reserved) + decimalMinor(row.due))]),
      );
    }
    return checkOperation({
      rules,
      kind: quote.kind,
      debits: quote.debits,
      balances,
      spent: monthSpent(decisions, now),
      reserved,
      pending: pendingDebits(decisions),
    });
  }

  async function settle(id) {
    if (settling.has(id)) return;
    settling.add(id);
    try {
      const { decisions } = await store.read();
      const entry = decisions.find((item) => item.id === id);
      if (!entry || entry.status !== 'success' || entry.leftSettled) return;
      const balances = await readBalances();
      await store.write((current) => ({ ...current, decisions: settleBalances(current.decisions, id, balances) }));
    } catch {
    } finally {
      settling.delete(id);
    }
  }
  const follow = async (id, result) => {
    const status = unwrap(result)?.status;
    if (!status) return;
    await store.write((current) => {
      const decisions = updateDecision(current.decisions, id, status);
      return decisions === current.decisions ? current : { ...current, decisions };
    });
    if (decisionStatus(status) === 'success') await settle(id);
  };

  function getQuote(id, kind) {
    const quote = quotes.get(id);
    if (!quote || (kind && quote.kind !== kind)) throw blocked('Praxis no reconoce esta cotización. Cotizá de nuevo.');
    return quote;
  }

  async function confirm(name, args) {
    const quote = getQuote(args.transactionId, confirms[name]);
    if (
      !quote.debits.length ||
      quote.debits.some((debit) => {
        const [code, amount] = amountParts(debit);
        return !currencyCode(code) || !plainAmount(amount);
      })
    )
      throw blocked('belo debe identificar los saldos a debitar antes de pedir la aprobación.');
    /** @type {{ allowed: boolean, reasons: { message: string }[] } | undefined} */
    let verdict;
    try {
      await store.write(
        async (current) => {
          if (current.decisions.some((entry) => entry.id === quote.id && entry.status !== 'blocked')) {
            throw blocked('Ya existe una solicitud para esta cotización. Consultá su estado.');
          }
          const balances = await readBalances();
          const now = new Date();
          if (Date.parse(quote.expiresAt) <= now.getTime()) throw blocked('La cotización venció. Prepará una nueva.');
          verdict = verdictFor(quote, balances, current, now);
          const status = verdict.allowed ? 'requested' : 'blocked';
          const book =
            verdict.allowed && quote.context ? reserveOperation(current.book, quote.context, quote) : current.book;
          const decisions = recordDecision(current.decisions, decisionEntry(quote, verdict, status, now), now);
          return { ...current, book, decisions };
        },
        { confirmation: true },
      );
    } catch (error) {
      throw blocked(error instanceof Error ? error.message : String(error));
    }
    if (!verdict?.allowed) throw blocked((verdict?.reasons ?? []).map((reason) => reason.message).join(' '));

    const result = await client.call(name, { transactionId: quote.id });
    await follow(quote.id, result);
    return result;
  }

  async function call(name, args = {}) {
    if (Object.hasOwn(previews, name)) {
      const result = await client.call(name, args);
      try {
        const data = unwrap(result);
        const quote = quoteFrom(
          result,
          previews[name],
          args,
          data?.recipientName ?? args.address ?? args.pairCode ?? '',
        );
        quotes.set(quote.id, quote);
      } catch {}
      return result;
    }
    if (Object.hasOwn(confirms, name)) {
      if (args.waitForApproval !== true) return confirm(name, args);
      const { decisions } = await store.read();
      if (
        !decisions.some(
          (entry) => entry.id === args.transactionId && entry.kind === confirms[name] && entry.status === 'requested',
        )
      ) {
        return call('get_transaction', { transactionId: args.transactionId });
      }
    }
    const result = await client.call(name, args);
    if (name === 'get_transaction' && unwrap(result)?.id !== args.transactionId) {
      throw new Error('belo no devolvió el comprobante solicitado.');
    }
    if (confirms[name] || name === 'get_transaction') await follow(args.transactionId, result);
    return result;
  }

  async function check(review, { balances, reserved = {}, context }) {
    const quote = {
      ...getQuote(review.id, review.kind),
      title: review.title,
      purpose: review.purpose,
      reserved,
      context,
    };
    quotes.set(quote.id, quote);
    const verdict = verdictFor(quote, balances, await store.read(), new Date());
    if (!verdict.allowed)
      await store.write((current) => {
        if (current.decisions.some((entry) => entry.id === quote.id && entry.status !== 'blocked')) return current;
        return { ...current, decisions: recordDecision(current.decisions, decisionEntry(quote, verdict, 'blocked')) };
      });
    return verdict;
  }

  return { ...client, call, check };
}
