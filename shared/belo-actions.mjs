export const READ_SCOPES = [
  'account:read',
  'deposits:read',
  'transactions:read',
  'contacts:read',
  'vaults:read',
  'transfers:read',
  'pix:read',
];
export const OPERATION_SCOPES = ['transfers:initiate', 'pix:write', 'swaps:execute'];
export const BELO_TOOLS = new Set(
  [
    'get_balances',
    'get_deposit_addresses',
    'list_transactions',
    'get_transaction',
    'list_contacts',
    'get_contact',
    'list_vaults',
    'get_vault',
    'get_transfer_networks',
    'get_pix_payout_price',
    'find_pix_recipient',
    'accept_pix_payout_terms',
    'preview_transfer',
    'confirm_transfer',
    'preview_pix_payout',
    'confirm_pix_payout',
    'preview_swap',
    'confirm_swap',
  ].map((name) => 'belo_' + name),
);
export const BELO_RESOURCE = 'https://b2b.belo.app';
export const BELO_ISSUER = 'https://bifrost.belo.app';

export function approvalLink(value) {
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      (url.hostname === 'belo.app' || url.hostname.endsWith('.belo.app'))
    )
      return url.href;
  } catch {}
  return null;
}
