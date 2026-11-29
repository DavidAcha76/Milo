import { quoteFrom, rows, unwrap } from './belo-consultor.mjs';
import { checkOperation, decisionEntry, monthSpent, recordDecision, updateDecision } from './praxis-rules.mjs';

const previews = { preview_transfer:'transfer', preview_pix_payout:'pix', preview_swap:'swap' };
const confirms = { confirm_transfer:'transfer', confirm_pix_payout:'pix', confirm_swap:'swap' };
// Marks errors where Praxis stopped the operation before belo was called, so the screen can say no money moved.
function blocked(message) {
  const error = new Error(message);
  error.name = 'PraxisBlocked';
  return error;
}

// Every confirmation passes through here, so no screen can request a belo approval that breaks the rules.
// shortcut: rules are checked in the app, not on a server; a modified app could skip them. belo's own approval still applies.
export function guardClient(client, store) {
  const quotes = new Map();
  const reservedFor = new Map();
  let queue = Promise.resolve();

  async function verdictFor(quote, balances) {
    const { rules, decisions } = await store.read();
    return checkOperation({ rules, kind:quote.kind, debits:quote.debits, balances,
      spent:monthSpent(decisions), reserved:reservedFor.get(quote.id) ?? {} });
  }
  const follow = (id, result) => {
    const status = unwrap(result)?.status;
    return status ? store.write((list) => updateDecision(list, id, status)) : undefined;
  };

  async function verify(id, kind) {
    const quote = quotes.get(id);
    if (!quote || (kind && quote.kind !== kind)) throw blocked('Praxis no reconoce esta cotización. Cotizá de nuevo.');
    const balances = rows(await client.call('get_balances'), ['balances','currencies','items']);
    const verdict = await verdictFor(quote, balances);
    if (!verdict.allowed) {
      await store.write((list) => recordDecision(list, decisionEntry(quote, verdict, 'blocked')));
      throw blocked(verdict.reasons.map((reason) => reason.message).join(' '));
    }
    return { quote, verdict };
  }

  async function confirm(name, args) {
    const { quote, verdict } = await verify(args.transactionId, confirms[name]);
    // Recorded before the call: if belo's answer is lost, the amount still counts against the budget.
    await store.write((list) => recordDecision(list, decisionEntry(quote, verdict, 'requested')));
    const result = await client.call(name, args);
    await follow(quote.id, result);
    return result;
  }

  async function call(name, args = {}) {
    if (previews[name]) {
      const result = await client.call(name, args);
      try {
        const data = unwrap(result);
        const quote = quoteFrom(result, previews[name], args, data?.recipientName ?? args.address ?? args.pairCode ?? '');
        quotes.set(quote.id, quote);
      } catch {
        // The screen that asked for the quote reports an unusable answer; an unknown quote cannot be confirmed.
      }
      return result;
    }
    if (confirms[name] && !args.waitForApproval) {
      const run = queue.then(() => confirm(name, args));
      queue = run.catch(() => {});
      return run;
    }
    const result = await client.call(name, args);
    if (confirms[name] || name === 'get_transaction') await follow(args.transactionId, result);
    return result;
  }

  async function check(quote, { balances, reserved = {} }) {
    quotes.set(quote.id, quote);
    reservedFor.set(quote.id, reserved);
    const verdict = await verdictFor(quote, balances);
    if (!verdict.allowed) await store.write((list) => recordDecision(list, decisionEntry(quote, verdict, 'blocked')));
    return verdict;
  }

  return { ...client, call, check, verify:(id) => verify(id) };
}
