import { decimalMinor, networkKey } from './belo-finance.mjs';

const chains = {
  ARBITRUM: ['Arbitrum', 42161, 0],
  BASE: ['Base', 8453, 1],
  POLYGON: ['Polygon', 137, 2],
  ETHEREUM: ['Ethereum', 1, 3],
  AVALANCHE: ['Avalanche C-Chain', 43114, 4],
};
const networkLabels = {
  SOLANA: 'Solana',
  OPTIMISM: 'Optimism',
  BSC: 'BNB Smart Chain',
  TRON: 'Tron',
  PLASMA: 'Plasma',
  BITCOIN: 'Bitcoin',
};
const twins = {
  ARGT: [
    '0x59863989d080B22476DB95656d0C3CC18be92214',
    '0xf016413834E6D1A14F3D628B11D6Ef725a6bdbDD',
    '0x50464bE58912745447E24EB3bbDedcee10D3E056',
    '0x59863989d080B22476DB95656d0C3CC18be92214',
    '0x2E4e93eCA2E16E4989b894e188B7F7fC0175703B',
  ],
  BRAT: [
    '0xC4ed6Aba5373D78E160F4df39e011F078Be54df8',
    '0xFEE29845569570F8e0119291dff77B7b93283aaB',
    '0x59863989d080B22476DB95656d0C3CC18be92214',
    '0xFEE29845569570F8e0119291dff77B7b93283aaB',
    '0xC4ed6Aba5373D78E160F4df39e011F078Be54df8',
  ],
  COLT: [
    '0xa16d5DB80A45157E0e451750B81FF0CC0b61d558',
    '0xD70ad085684b2A9f4B5d54D7BDB2ecA37a273216',
    '0x1EA02bA45fC146F534b371c49fBB2a4c86dce93d',
    '0xf016413834E6D1A14F3D628B11D6Ef725a6bdbDD',
    '0xe8dbC4680235cCAeFf48e4C0B0EaceeBb89E5e17',
  ],
  PERT: [
    '0x899438713f62B04d6CD8e8709986F7256fB6E3d9',
    '0xD09ABA2969B822d66DC4Bc3bB58eE520Bcf9f0C3',
    '0x53Bd6E8Af3DA05781afC98729378424f66c9Da52',
    '0x6d937FF125CAeb81B33EE166be50f482d61e1466',
    '0xa16d5DB80A45157E0e451750B81FF0CC0b61d558',
  ],
  MEXT: [
    '0xb96aA6babCcD738d6644ADd4912fE5eFbEBF5a25',
    '0x59863989d080B22476DB95656d0C3CC18be92214',
    '0xb9A848a8E1AFf1a16A27F1AD3B66D873d5C38D62',
    '0x25DF36D0ec7D26EC791316167A5E949e65c9F8E5',
    '0x899438713f62B04d6CD8e8709986F7256fB6E3d9',
  ],
  CHLT: [
    '0xe8dbC4680235cCAeFf48e4C0B0EaceeBb89E5e17',
    '0x95ef2370166b250e7CE3b8F236c7e7E9feD12c2e',
    '0xfa658f62CA6cacaa769035AdBcbeD9Bf75f9f72D',
    '0x350fc4F9aA8Fd42db5e8a7242E80beaeD76Db7bb',
    '0xb96aA6babCcD738d6644ADd4912fE5eFbEBF5a25',
  ],
  BOLT: [
    '0x1edF5E61B6a4Fe19FEf3A695328F61aAa07728eA',
    '0x1d2E8C1Fe82ab2AD8dc43eD98A2F507Dfb5b4995',
    '0x20ECA820D3cd00ed9C9f2861Cdf6429baCD8ed55',
    '0x619FB742CB2B77361793DAaEBac8017642178a56',
    '0x1edF5E61B6a4Fe19FEf3A695328F61aAa07728eA',
  ],
};
const usdc = {
  BASE: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  ETHEREUM: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  POLYGON: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
  ARBITRUM: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
  AVALANCHE: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
};
export function depositRows(data) {
  const result = [];
  function visit(value, currency, depth = 0) {
    if (depth > 4) return;
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, currency, depth + 1);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const code = value.currencyCode ?? value.currency ?? value.asset ?? currency;
    const network =
      value.networkName ??
      value.network?.name ??
      value.network ??
      value.chain ??
      value.addressType ??
      value.networkCode;
    const address = value.address ?? value.value;
    if (
      [code, network, address].every((part) => typeof part === 'string' && /^[\x21-\x7e][\x20-\x7e]{0,169}$/.test(part))
    ) {
      const route = {
        currency: code,
        network,
        address,
        memo: value.memo ?? value.tag ?? value.destinationTag,
        contract: value.contractAddress ?? value.tokenAddress,
      };
      const key = JSON.stringify([code, network, value.address, route.memo]);
      if (!result.some((r) => r.key === key)) result.push({ ...route, key });
    }
    for (const field of ['addresses', 'depositAddresses', 'networks', 'items', 'currencies'])
      visit(value[field], code, depth + 1);
    if (!code && !address) {
      for (const [key, entries] of Object.entries(value)) {
        if (/^[A-Z][a-zA-Z\d.]{1,9}$/.test(key)) visit(entries, key, depth + 1);
      }
    }
  }
  visit(data);
  return result;
}

export function networkName(network) {
  const key = networkKey(network);
  if (key === 'BITCOIN') {
    if (/bech32/i.test(network)) return 'Bitcoin (SegWit)';
    if (/p2pkh/i.test(network)) return 'Bitcoin (Legacy)';
  }
  return chains[key]?.[0] ?? networkLabels[key] ?? network;
}

export function receiveInstructions(route, amount = '', demo = false) {
  const key = networkKey(route.network);
  const brand = demo ? 'EJEMPLO DE PRAXIS · No enviar fondos' : 'Depósito en belo';
  const text = [
    brand,
    'Moneda: ' + route.currency,
    'Red: ' + networkName(route.network),
    'Dirección: ' + route.address,
    route.memo != null && route.memo !== '' && 'Memo o etiqueta: ' + route.memo,
    amount && 'Importe: ' + amount + ' ' + route.currency,
  ]
    .filter(Boolean)
    .join('\n');
  const chain = chains[key];
  const code = route.currency.toUpperCase();
  const contract = code === 'USDC' ? usdc[key] : twins[code]?.[chain?.[2]];
  const units = amount ? decimalMinor(amount, code === 'USDC' ? 6 : 18) : null;
  const hexAddress = /^0x[0-9a-f]{40}$/i;
  const memoRequired = route.memo != null && route.memo !== '';
  const ambiguousUsdc = code === 'USDC' && ['ARBITRUM', 'POLYGON', 'AVALANCHE'].includes(key);
  const matches = route.contract
    ? typeof route.contract === 'string' && route.contract.toLowerCase() === contract?.toLowerCase()
    : !ambiguousUsdc;
  const payment =
    !demo && !memoRequired && chain && contract && matches && hexAddress.test(route.address) && units > 0n
      ? 'ethereum:' + contract + '@' + chain[1] + '/transfer?address=' + route.address + '&uint256=' + units
      : null;
  return { text, qr: payment || text, payment: Boolean(payment) };
}
