import { SupportedChain, COMMON_ASSET_ALIASES } from './models';

export interface ChainInfo {
  id: SupportedChain;
  name: string;
  symbol: string;
  nativeAssetId: string;
  decimals: number;
  explorerBaseUrl: string;
  addressPlaceholder: string;
}

export const CHAINS_CONFIG: Record<SupportedChain, ChainInfo> = {
  bitcoin: {
    id: 'bitcoin',
    name: 'Bitcoin',
    symbol: 'BTC',
    nativeAssetId: 'bitcoin',
    decimals: 8,
    explorerBaseUrl: 'https://mempool.space/address',
    addressPlaceholder: 'e.g. bc1q... or 1A1z...',
  },
  base: {
    id: 'base',
    name: 'Base (L2)',
    symbol: 'ETH',
    nativeAssetId: 'ethereum-base',
    decimals: 18,
    explorerBaseUrl: 'https://basescan.org/address',
    addressPlaceholder: 'e.g. 0x...',
  },
  ethereum: {
    id: 'ethereum',
    name: 'Ethereum Mainnet',
    symbol: 'ETH',
    nativeAssetId: 'ethereum',
    decimals: 18,
    explorerBaseUrl: 'https://etherscan.io/address',
    addressPlaceholder: 'e.g. 0x...',
  },
  cosmos: {
    id: 'cosmos',
    name: 'Cosmos Hub',
    symbol: 'ATOM',
    nativeAssetId: 'cosmos',
    decimals: 6,
    explorerBaseUrl: 'https://mintscan.io/cosmos/address',
    addressPlaceholder: 'e.g. cosmos1...',
  },
  sui: {
    id: 'sui',
    name: 'Sui Network',
    symbol: 'SUI',
    nativeAssetId: 'sui',
    decimals: 9,
    explorerBaseUrl: 'https://suiscan.xyz/mainnet/account',
    addressPlaceholder: 'e.g. 0x...',
  },
  cardano: {
    id: 'cardano',
    name: 'Cardano',
    symbol: 'ADA',
    nativeAssetId: 'cardano',
    decimals: 6,
    explorerBaseUrl: 'https://cardanoscan.io/address',
    addressPlaceholder: 'e.g. addr1...',
  },
};

export function getExplorerUrl(chain: SupportedChain, address: string): string {
  const config = CHAINS_CONFIG[chain];
  if (!config) return '#';
  return `${config.explorerBaseUrl}/${encodeURIComponent(address.trim())}`;
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address) return '';
  const trimmed = address.trim();
  if (trimmed.length <= chars * 2 + 3) return trimmed;
  const prefixLen = trimmed.toLowerCase().startsWith('0x') ? chars + 2 : chars;
  return `${trimmed.slice(0, prefixLen)}...${trimmed.slice(-chars)}`;
}

export interface ParsedAddressResult {
  address: string;
  chain?: SupportedChain;
  sourceType: 'raw_address' | 'explorer_url' | 'uri_scheme';
}

export function parseAndNormalizeAddress(
  input: string,
  hintChain?: SupportedChain
): ParsedAddressResult | null {
  if (!input || typeof input !== 'string') return null;
  let raw = input.trim();
  if (!raw) return null;

  let detectedChain: SupportedChain | undefined = hintChain;
  let sourceType: ParsedAddressResult['sourceType'] = 'raw_address';

  // 1. Check URI schemes (e.g. bitcoin:bc1q...?amount=1, ethereum:0x...)
  const uriMatch = raw.match(/^([a-zA-Z0-9_-]+):([^?#\s]+)/);
  if (uriMatch) {
    const scheme = uriMatch[1].toLowerCase();
    const payload = uriMatch[2];
    sourceType = 'uri_scheme';

    if (scheme === 'bitcoin' || scheme === 'btc') {
      detectedChain = 'bitcoin';
      raw = payload;
    } else if (scheme === 'ethereum' || scheme === 'eth') {
      detectedChain = 'ethereum';
      raw = payload;
    } else if (scheme === 'base') {
      detectedChain = 'base';
      raw = payload;
    } else if (scheme === 'cosmos') {
      detectedChain = 'cosmos';
      raw = payload;
    } else if (scheme === 'sui') {
      detectedChain = 'sui';
      raw = payload;
    } else if (scheme === 'cardano') {
      detectedChain = 'cardano';
      raw = payload;
    }
  }

  // 2. Check Explorer URLs (e.g. https://mempool.space/address/..., https://basescan.org/address/...)
  const urlLower = raw.toLowerCase();
  if (
    urlLower.includes('mempool.space') ||
    urlLower.includes('blockstream.info') ||
    urlLower.includes('blockchain.com') ||
    urlLower.includes('basescan.org') ||
    urlLower.includes('etherscan.io') ||
    urlLower.includes('mintscan.io') ||
    urlLower.includes('suiscan.xyz') ||
    urlLower.includes('cardanoscan.io') ||
    urlLower.includes('/address/') ||
    urlLower.includes('/account/')
  ) {
    sourceType = 'explorer_url';

    if (
      urlLower.includes('mempool.space') ||
      urlLower.includes('blockstream.info') ||
      urlLower.includes('blockchain.com')
    ) {
      detectedChain = 'bitcoin';
    } else if (urlLower.includes('basescan.org')) {
      detectedChain = 'base';
    } else if (urlLower.includes('etherscan.io')) {
      detectedChain = 'ethereum';
    } else if (urlLower.includes('mintscan.io')) {
      detectedChain = 'cosmos';
    } else if (urlLower.includes('suiscan.xyz')) {
      detectedChain = 'sui';
    } else if (urlLower.includes('cardanoscan.io')) {
      detectedChain = 'cardano';
    }

    // Extract address part after /address/ or /account/
    const addrUrlMatch = raw.match(/(?:address|account)\/([a-zA-Z0-9_-]+)/i);
    if (addrUrlMatch && addrUrlMatch[1]) {
      raw = addrUrlMatch[1];
    } else {
      try {
        const urlObj = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
        const segments = urlObj.pathname.split('/').filter(Boolean);
        if (segments.length > 0) {
          raw = segments[segments.length - 1];
        }
      } catch {
        // Fallback
      }
    }
  }

  // Clean trailing query strings or slashes
  raw = raw.replace(/[/?#].*$/, '').trim();

  // 3. Auto-detect chain from address pattern if still undefined
  const rawLower = raw.toLowerCase();
  if (!detectedChain) {
    if (rawLower.startsWith('bc1') || /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(raw)) {
      detectedChain = 'bitcoin';
    } else if (rawLower.startsWith('cosmos1')) {
      detectedChain = 'cosmos';
    } else if (rawLower.startsWith('addr1') || rawLower.startsWith('stake1')) {
      detectedChain = 'cardano';
    } else if (rawLower.startsWith('0x')) {
      if (rawLower.length === 42) {
        detectedChain = hintChain === 'ethereum' ? 'ethereum' : 'base';
      } else if (rawLower.length > 60) {
        detectedChain = 'sui';
      }
    }
  }

  // Lowercase Bech32 addresses (Bitcoin bc1, Cosmos cosmos1, Cardano addr1 / stake1)
  if (rawLower.startsWith('bc1') || rawLower.startsWith('cosmos1') || rawLower.startsWith('addr1') || rawLower.startsWith('stake1')) {
    raw = rawLower;
  }

  return {
    address: raw,
    chain: detectedChain,
    sourceType,
  };
}

export function validateAddress(chain: SupportedChain, address: string): boolean {
  if (!address || typeof address !== 'string') return false;
  const parsed = parseAndNormalizeAddress(address, chain);
  if (!parsed || !parsed.address) return false;
  const cleanAddr = parsed.address;

  switch (chain) {
    case 'bitcoin': {
      const lower = cleanAddr.toLowerCase();
      // SegWit / Taproot Bech32 or Bech32m
      if (lower.startsWith('bc1')) {
        return /^bc1[a-z0-9]{11,90}$/.test(lower);
      }
      // Legacy (1...) or P2SH (3...) Base58
      return /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(cleanAddr);
    }

    case 'ethereum':
    case 'base':
      // EVM: 0x followed by 40 hex characters
      return /^0x[a-fA-F0-9]{40}$/.test(cleanAddr);

    case 'cosmos':
      // Cosmos Hub: cosmos1 followed by bech32 chars
      return /^cosmos1[a-z0-9]{38,58}$/.test(cleanAddr.toLowerCase());

    case 'sui':
      // Sui: 0x followed by 64 hex characters (sometimes shorter or 66 total)
      return /^0x[a-fA-F0-9]{2,64}$/.test(cleanAddr);

    case 'cardano':
      // Cardano: addr1 or stake1 followed by bech32
      return /^(addr1|stake1)[a-z0-9]{50,105}$/.test(cleanAddr.toLowerCase());

    default:
      return cleanAddr.length > 5;
  }
}

function formatUnits(rawAmount: bigint, decimals: number): string {
  const isNegative = rawAmount < 0n;
  const abs = isNegative ? -rawAmount : rawAmount;
  const base = 10n ** BigInt(decimals);

  const integerPart = abs / base;
  const fractionalPart = abs % base;

  let fracStr = fractionalPart.toString().padStart(decimals, '0');
  // Trim trailing zeros
  fracStr = fracStr.replace(/0+$/, '');

  const sign = isNegative ? '-' : '';
  if (!fracStr) {
    return `${sign}${integerPart.toString()}`;
  }
  return `${sign}${integerPart.toString()}.${fracStr}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      credentials: 'omit',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Bitcoin balance fetcher using public mempool.space REST API
 */
async function fetchBitcoinBalance(address: string): Promise<string> {
  const res = await fetchWithTimeout(`https://mempool.space/api/address/${encodeURIComponent(address)}`);
  if (!res.ok) {
    throw new Error(`Bitcoin API error (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  const chainFunded = BigInt(data.chain_stats?.funded_txo_sum || 0);
  const chainSpent = BigInt(data.chain_stats?.spent_txo_sum || 0);
  const mempoolFunded = BigInt(data.mempool_stats?.funded_txo_sum || 0);
  const mempoolSpent = BigInt(data.mempool_stats?.spent_txo_sum || 0);

  const totalSats = chainFunded - chainSpent + (mempoolFunded - mempoolSpent);
  return formatUnits(totalSats > 0n ? totalSats : 0n, 8);
}

/**
 * Generic EVM native balance fetcher using standard JSON-RPC eth_getBalance
 */
async function fetchEvmNativeBalance(rpcUrl: string, address: string): Promise<string> {
  const res = await fetchWithTimeout(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'eth_getBalance',
      params: [address, 'latest'],
      id: 1,
    }),
  });

  if (!res.ok) {
    throw new Error(`EVM RPC error (${res.status})`);
  }

  const data = await res.json();
  if (data.error) {
    throw new Error(data.error.message || 'EVM RPC call failed');
  }

  const hexWei = data.result || '0x0';
  const weiBigInt = BigInt(hexWei);
  return formatUnits(weiBigInt, 18);
}

export interface BaseTokenDef {
  id: string;
  symbol: string;
  name: string;
  address: string;
  decimals: number;
  coingeckoId: string;
  iconUrl?: string;
}

export const BASE_ERC20_TOKENS: BaseTokenDef[] = [
  { id: 'usd-coin-base', symbol: 'USDC', name: 'USD Coin (Base)', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6, coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  { id: 'weth-base', symbol: 'WETH', name: 'Wrapped Ether', address: '0x4200000000000000000000000000000000000006', decimals: 18, coingeckoId: 'weth', iconUrl: 'https://coin-images.coingecko.com/coins/images/2518/thumb/weth.png' },
  { id: 'cbbtc-base', symbol: 'cbBTC', name: 'Coinbase Wrapped BTC', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', decimals: 8, coingeckoId: 'coinbase-wrapped-btc', iconUrl: 'https://coin-images.coingecko.com/coins/images/39934/thumb/cbbtc.webp' },
  { id: 'cbeth-base', symbol: 'cbETH', name: 'Coinbase Wrapped Staked ETH', address: '0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22', decimals: 18, coingeckoId: 'coinbase-wrapped-staked-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/27008/thumb/cbeth.png' },
  { id: 'aero', symbol: 'AERO', name: 'Aerodrome Finance', address: '0x940181a94A35A4569E4529A3CDfB74e38FD98631', decimals: 18, coingeckoId: 'aerodrome-finance', iconUrl: 'https://coin-images.coingecko.com/coins/images/31745/thumb/aerodrome.png' },
  { id: 'degen-base', symbol: 'DEGEN', name: 'Degen (Base)', address: '0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed', decimals: 18, coingeckoId: 'degen-base', iconUrl: 'https://coin-images.coingecko.com/coins/images/34515/thumb/android-chrome-512x512.png' },
  { id: 'brett', symbol: 'BRETT', name: 'Based Brett', address: '0x532f27101965dd16442E59d40670FaF5eBB142E4', decimals: 18, coingeckoId: 'based-brett', iconUrl: 'https://coin-images.coingecko.com/coins/images/35529/thumb/BRETT_LOGO_200x200.png' },
  { id: 'toshi', symbol: 'TOSHI', name: 'Toshi', address: '0xAC1Bd2486aAf3B5C0fc3Fd868558b082a531B2B4', decimals: 18, coingeckoId: 'toshi', iconUrl: 'https://coin-images.coingecko.com/coins/images/31227/thumb/toshi.png' },
  { id: 'virtual', symbol: 'VIRTUAL', name: 'Virtuals Protocol', address: '0x0b3e328455c4059EEb9e3f84b5543F74E24e7E1b', decimals: 18, coingeckoId: 'virtual-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/33457/thumb/virtual.png' },
  { id: 'wsteth-base', symbol: 'wstETH', name: 'Lido Wrapped Staked ETH', address: '0xc1CBa3fCea344f92D9239c08C0568f6F2F0ee452', decimals: 18, coingeckoId: 'wrapped-steth', iconUrl: 'https://coin-images.coingecko.com/coins/images/18834/thumb/wstETH.png' },
  { id: 'reth-base', symbol: 'rETH', name: 'Rocket Pool ETH', address: '0xB6Fe221Fe9EeF5aBa221c348bA20A1Bf5e73624c', decimals: 18, coingeckoId: 'rocket-pool-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/20764/thumb/reth.png' },
  { id: 'weeth-base', symbol: 'weETH', name: 'Wrapped eETH', address: '0x04C0599Ae5A44757c0af6F9eC3b93da8976c150A', decimals: 18, coingeckoId: 'wrapped-eeth', iconUrl: 'https://coin-images.coingecko.com/coins/images/33934/thumb/weETH.png' },
  { id: 'ezeth-base', symbol: 'ezETH', name: 'Renzo Restaked ETH', address: '0x2416092f143378750bb29b79eD961ab195CcEea5', decimals: 18, coingeckoId: 'renzo-restaked-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/34685/thumb/ezETH.png' },
  { id: 'usdbc-base', symbol: 'USDbC', name: 'Bridged USD Coin (Base)', address: '0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA', decimals: 6, coingeckoId: 'bridged-usd-coin-base', iconUrl: 'https://coin-images.coingecko.com/coins/images/6319/thumb/usdc.png' },
  { id: 'dai', symbol: 'DAI', name: 'Dai Stablecoin', address: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb', decimals: 18, coingeckoId: 'dai', iconUrl: 'https://coin-images.coingecko.com/coins/images/9956/thumb/Badge_Dai.png' },
  { id: 'eurc-base', symbol: 'EURC', name: 'Euro Coin (Base)', address: '0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42', decimals: 6, coingeckoId: 'euro-coin', iconUrl: 'https://coin-images.coingecko.com/coins/images/26045/thumb/EURC.png' },
  { id: 'well', symbol: 'WELL', name: 'Moonwell', address: '0xA88594D404727625A9437C3f886C7643872296AE', decimals: 18, coingeckoId: 'moonwell', iconUrl: 'https://coin-images.coingecko.com/coins/images/26105/thumb/WELL.png' },
  { id: 'seam', symbol: 'SEAM', name: 'Seamless Protocol', address: '0x1C7a4804E2eC785291664F039d1907734c984766', decimals: 18, coingeckoId: 'seamless-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/33534/thumb/seam.png' },
  { id: 'extra', symbol: 'EXTRA', name: 'Extra Finance', address: '0x6f9bb499b922d99d1fa435cfd374495c024d67e5', decimals: 18, coingeckoId: 'extra-finance', iconUrl: 'https://coin-images.coingecko.com/coins/images/30248/thumb/extra.png' },
  { id: 'moxie', symbol: 'MOXIE', name: 'Moxie', address: '0x8C9037D1Ef5c6D1f6816278C7AAF5491d24CD527', decimals: 18, coingeckoId: 'moxie', iconUrl: 'https://coin-images.coingecko.com/coins/images/39474/thumb/moxie.png' },
  { id: 'clanker', symbol: 'CLANKER', name: 'Clanker', address: '0x1bc0c42215582d5A085795f4baDbaC3ff36d1Bcb', decimals: 18, coingeckoId: 'token-bot', iconUrl: 'https://coin-images.coingecko.com/coins/images/51441/thumb/clanker.png' },
  { id: 'keycat', symbol: 'KEYCAT', name: 'Keyboard Cat', address: '0x9a26F5433671751C3276a065f57e5a02D2817973', decimals: 18, coingeckoId: 'keyboard-cat', iconUrl: 'https://coin-images.coingecko.com/coins/images/36528/thumb/keycat.png' },
  { id: 'higher', symbol: 'HIGHER', name: 'Higher', address: '0x0578d8A44db98B23BF096A382e016e29a5CE0ffe', decimals: 18, coingeckoId: 'higher', iconUrl: 'https://coin-images.coingecko.com/coins/images/36440/thumb/higher.png' },
  { id: 'miggles', symbol: 'MIGGLES', name: 'Mister Miggles', address: '0xB1a03E34f03Aa7a7f42f567B5478065A683610B7', decimals: 18, coingeckoId: 'mr-miggles', iconUrl: 'https://coin-images.coingecko.com/coins/images/39276/thumb/miggles.png' },
  { id: 'tybg', symbol: 'TYBG', name: 'Base God', address: '0x0d97F261b1e88845184f678e2d1e7a98D9FD38dE', decimals: 18, coingeckoId: 'base-god', iconUrl: 'https://coin-images.coingecko.com/coins/images/34360/thumb/tybg.png' },
  { id: 'tbtc', symbol: 'tBTC', name: 'tBTC v2', address: '0x236aa50979D5f3De3Bd1Eeb40E81137F22ab794b', decimals: 18, coingeckoId: 'tbtc', iconUrl: 'https://coin-images.coingecko.com/coins/images/11224/thumb/tBTC.png' },
  { id: 'link', symbol: 'LINK', name: 'Chainlink', address: '0x88Fb150BDc53A65fe94Dea0c9BA0a6dAf8C6e196', decimals: 18, coingeckoId: 'chainlink', iconUrl: 'https://coin-images.coingecko.com/coins/images/877/thumb/chainlink-new-logo.png' },
  { id: 'snx', symbol: 'SNX', name: 'Synthetix', address: '0x22e6966B799c4D5B13BE962E1D117b56327FDa66', decimals: 18, coingeckoId: 'havven', iconUrl: 'https://coin-images.coingecko.com/coins/images/3406/thumb/SNX.png' },
  { id: 'uni', symbol: 'UNI', name: 'Uniswap', address: '0x6fC97034870c5ff4fDce70A06Bbe346Eb9dD1743', decimals: 18, coingeckoId: 'uniswap', iconUrl: 'https://coin-images.coingecko.com/coins/images/12504/thumb/uniswap-uni.png' },
  { id: 'pepe', symbol: 'PEPE', name: 'Pepe', address: '0x5282143FddD3035D5BC67Ef065F66Ca901158652', decimals: 18, coingeckoId: 'pepe', iconUrl: 'https://coin-images.coingecko.com/coins/images/29850/thumb/pepe-token.jpeg' },
  { id: 'venice-token', symbol: 'VVV', name: 'Venice Token', address: '0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf', decimals: 18, coingeckoId: 'venice-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/54023/thumb/VVV_Token_Transparent.png' },
  { id: 'diem', symbol: 'DIEM', name: 'Diem', address: '0xF4d97F2da56e8c3098f3a8D538DB630A2606a024', decimals: 18, coingeckoId: 'diem', iconUrl: 'https://coin-images.coingecko.com/coins/images/68436/thumb/DIEM_SeaMid_-_200px.png' }
];

export const VENICE_TOKEN_ADDR = '0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf';
export const VENICE_STAKING_ADDR = '0x321b7ff75154472B18EDb199033fF4D116F340Ff';
export const DIEM_TOKEN_ADDR = '0xF4d97F2da56e8c3098f3a8D538DB630A2606a024';
export const SDIEM_TOKEN_ADDR = '0x8065228a8156590A8BFca30678394e9db91f80Ee';
export const CSDIEM_TOKEN_ADDR = '0x78B8726929911044748374178CB2D417A54319e5';

export const BASE_RPC_ENDPOINTS = [
  'https://mainnet.base.org',
  'https://base-rpc.publicnode.com',
  'https://1rpc.io/base',
];

export const ETHEREUM_RPC_ENDPOINTS = [
  'https://ethereum-rpc.publicnode.com',
  'https://1rpc.io/eth',
];

export const SUI_GRAPHQL_ENDPOINT = 'https://graphql.mainnet.sui.io/graphql';

export const SUI_RPC_ENDPOINTS = [
  'https://sui-rpc.publicnode.com',
  'https://fullnode.mainnet.sui.io:443',
];

/**
 * Robust JSON-RPC caller with automatic fallback across multiple Base RPC nodes
 */
export async function callBaseRpc(payload: any): Promise<any> {
  for (const ep of BASE_RPC_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(ep, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data) && data.some((d) => d?.error && (d.error.code === -32016 || d.error.code === 429))) {
        continue;
      }
      if (data && !Array.isArray(data) && data.error && (data.error.code === -32016 || data.error.code === 429)) {
        continue;
      }
      return data;
    } catch {
      // try next RPC
    }
  }
  return null;
}

/**
 * Helper to query multiple Base ERC-20 token balances in batches of 10,
 * and seamlessly aggregates Venice (VVV) and Diem (DIEM) staked positions & rewards.
 */
async function fetchBaseTokens(
  address: string,
  extraContracts: string[] = []
): Promise<{ results: OnChainBalanceResult[]; scanComplete: boolean }> {
  const cleanAddr = address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const dataPayload = `0x70a08231${cleanAddr}`;

  const allTokens = [...BASE_ERC20_TOKENS];
  const existingAddrs = new Set(allTokens.map((t) => t.address.toLowerCase()));

  const knownStakingAddrs = new Set([
    VENICE_STAKING_ADDR.toLowerCase(),
    SDIEM_TOKEN_ADDR.toLowerCase(),
    CSDIEM_TOKEN_ADDR.toLowerCase(),
  ]);

  for (const contract of extraContracts) {
    const norm = contract.toLowerCase().trim();
    if (/^0x[a-f0-9]{40}$/.test(norm) && !existingAddrs.has(norm) && !knownStakingAddrs.has(norm)) {
      existingAddrs.add(norm);
      allTokens.push({
        id: `custom-${norm.slice(2, 10)}`,
        symbol: 'TOKEN',
        name: `Custom Token (${norm.slice(0, 6)}...)`,
        address: norm,
        decimals: 18,
        coingeckoId: '',
      });
    }
  }

  const results: OnChainBalanceResult[] = [];
  const rawTokenUnits = new Map<string, bigint>();
  const chunkSize = 10; // Base RPC enforces maximum 10 calls in 1 batch
  let allBatchesSucceeded = true;

  for (let i = 0; i < allTokens.length; i += chunkSize) {
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    const chunk = allTokens.slice(i, i + chunkSize);
    const payload = chunk.map((t, idx) => ({
      jsonrpc: '2.0',
      id: i + idx,
      method: 'eth_call',
      params: [{ to: t.address, data: dataPayload }, 'latest'],
    }));

    try {
      const batchRes = await callBaseRpc(payload);
      if (!Array.isArray(batchRes)) {
        allBatchesSucceeded = false;
        continue;
      }

      for (const item of batchRes) {
        if (!item.result || item.result === '0x' || item.result === '0x0') continue;
        try {
          const rawUnits = BigInt(item.result);
          if (rawUnits > 0n) {
            const token = allTokens[item.id];
            if (token) {
              rawTokenUnits.set(token.id, rawUnits);
              const formatted = formatUnits(rawUnits, token.decimals);
              results.push({
                assetId: token.id,
                symbol: token.symbol,
                name: token.name,
                quantity: formatted,
                network: 'Base',
                coingeckoId: token.coingeckoId,
                iconUrl: token.iconUrl,
              });
            }
          }
        } catch {
          // ignore parsing error
        }
      }
    } catch {
      allBatchesSucceeded = false;
    }
  }

  let stakingScanComplete = true;
  // 2. Query Venice (VVV) & Diem (DIEM) Staking positions and rewards
  try {
    const stakingPayload = [
      { jsonrpc: '2.0', id: 1001, method: 'eth_call', params: [{ to: VENICE_STAKING_ADDR, data: `0x70a08231${cleanAddr}` }, 'latest'] }, // sVVV balance
      { jsonrpc: '2.0', id: 1002, method: 'eth_call', params: [{ to: VENICE_STAKING_ADDR, data: `0x31d7a262${cleanAddr}` }, 'latest'] }, // pending VVV rewards
      { jsonrpc: '2.0', id: 1003, method: 'eth_call', params: [{ to: SDIEM_TOKEN_ADDR, data: `0x70a08231${cleanAddr}` }, 'latest'] }, // sDIEM balance
      { jsonrpc: '2.0', id: 1004, method: 'eth_call', params: [{ to: SDIEM_TOKEN_ADDR, data: `0x008cc262${cleanAddr}` }, 'latest'] }, // sDIEM USDC rewards
      { jsonrpc: '2.0', id: 1005, method: 'eth_call', params: [{ to: CSDIEM_TOKEN_ADDR, data: `0x70a08231${cleanAddr}` }, 'latest'] }, // csDIEM balance
      { jsonrpc: '2.0', id: 1007, method: 'eth_call', params: [{ to: DIEM_TOKEN_ADDR, data: `0x9503b15c${cleanAddr}` }, 'latest'] }, // DIEM token contract native stakedInfos
    ];

    const stakingRes = await callBaseRpc(stakingPayload);
    if (!Array.isArray(stakingRes)) {
      stakingScanComplete = false;
    }
    const getVal = (id: number): bigint => {
      const item = Array.isArray(stakingRes) ? stakingRes.find((d: any) => d?.id === id) : null;
      if (!item || !item.result || item.result === '0x' || item.result === '0x0') return 0n;
      try {
        return BigInt(item.result);
      } catch {
        return 0n;
      }
    };

    const sVvvUnits = getVal(1001);
    const vvvRewardsUnits = getVal(1002);
    const sDiemUnits = getVal(1003);
    const sDiemUsdcRewardsUnits = getVal(1004);
    const csDiemUnits = getVal(1005);

    // Check DIEM native contract direct staking (returns amountStaked, coolDownEnd, coolDownAmount)
    let diemContractStakedUnits = 0n;
    const diemStakedItem = Array.isArray(stakingRes) ? stakingRes.find((d: any) => d?.id === 1007) : null;
    if (diemStakedItem?.result && typeof diemStakedItem.result === 'string' && diemStakedItem.result.length >= 194) {
      try {
        const hex = diemStakedItem.result.slice(2);
        const amountStaked = BigInt('0x' + hex.slice(0, 64));
        const coolDownAmount = BigInt('0x' + hex.slice(128, 192));
        diemContractStakedUnits = amountStaked + coolDownAmount;
      } catch {
        // ignore parse error
      }
    }

    // If user holds csDIEM, convert shares to equivalent sDIEM (DIEM)
    let csDiemInSdiemUnits = 0n;
    if (csDiemUnits > 0n) {
      try {
        const convertPayload = {
          jsonrpc: '2.0',
          id: 1006,
          method: 'eth_call',
          params: [
            {
              to: CSDIEM_TOKEN_ADDR,
              data: `0x07a2d13a${csDiemUnits.toString(16).padStart(64, '0')}`,
            },
            'latest',
          ],
        };
        const convertRes = await callBaseRpc(convertPayload);
        if (convertRes?.result && convertRes.result !== '0x') {
          csDiemInSdiemUnits = BigInt(convertRes.result);
        } else {
          // csDIEM has 24 decimals, sDIEM has 18 decimals -> roughly divide by 10^6
          csDiemInSdiemUnits = csDiemUnits / 1000000n;
        }
      } catch {
        csDiemInSdiemUnits = csDiemUnits / 1000000n;
      }
    }

    // A. Aggregate VVV (Liquid + Staked sVVV + Accrued VVV Rewards)
    const totalStakedVvv = sVvvUnits + vvvRewardsUnits;
    if (totalStakedVvv > 0n) {
      const liquidVvvUnits = rawTokenUnits.get('venice-token') || 0n;
      const finalVvvUnits = liquidVvvUnits + totalStakedVvv;
      const formattedVvv = formatUnits(finalVvvUnits, 18);

      const existingVvv = results.find((r) => r.assetId === 'venice-token');
      if (existingVvv) {
        existingVvv.quantity = formattedVvv;
      } else {
        results.push({
          assetId: 'venice-token',
          symbol: 'VVV',
          name: 'Venice Token',
          quantity: formattedVvv,
          network: 'Base',
          coingeckoId: 'venice-token',
          iconUrl: 'https://coin-images.coingecko.com/coins/images/54023/thumb/VVV_Token_Transparent.png',
        });
      }
    }

    // B. Aggregate DIEM (Liquid + Contract Staked + Staked sDIEM + csDIEM)
    const totalStakedDiem = sDiemUnits + csDiemInSdiemUnits + diemContractStakedUnits;
    if (totalStakedDiem > 0n) {
      const liquidDiemUnits = rawTokenUnits.get('diem') || 0n;
      const finalDiemUnits = liquidDiemUnits + totalStakedDiem;
      const formattedDiem = formatUnits(finalDiemUnits, 18);

      const existingDiem = results.find((r) => r.assetId === 'diem');
      if (existingDiem) {
        existingDiem.quantity = formattedDiem;
      } else {
        results.push({
          assetId: 'diem',
          symbol: 'DIEM',
          name: 'Diem',
          quantity: formattedDiem,
          network: 'Base',
          coingeckoId: 'diem',
          iconUrl: 'https://coin-images.coingecko.com/coins/images/68436/thumb/DIEM_SeaMid_-_200px.png',
        });
      }
    }

    // C. Add sDIEM accrued rewards (denominated in USDC, 6 decimals)
    if (sDiemUsdcRewardsUnits > 0n) {
      const liquidUsdcUnits = rawTokenUnits.get('usd-coin-base') || 0n;
      const finalUsdcUnits = liquidUsdcUnits + sDiemUsdcRewardsUnits;
      const formattedUsdc = formatUnits(finalUsdcUnits, 6);

      const existingUsdc = results.find((r) => r.assetId === 'usd-coin-base');
      if (existingUsdc) {
        existingUsdc.quantity = formattedUsdc;
      } else {
        results.push({
          assetId: 'usd-coin-base',
          symbol: 'USDC',
          name: 'USD Coin (Base)',
          quantity: formattedUsdc,
          network: 'Base',
          coingeckoId: 'usd-coin',
          iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png',
        });
      }
    }
  } catch (err) {
    stakingScanComplete = false;
    console.warn('Failed to query Venice and Diem staking positions', err);
  }

  return { results, scanComplete: allBatchesSucceeded && stakingScanComplete };
}

async function fetchCosmosEndpoint(endpoint: string): Promise<any> {
  try {
    const res = await fetchWithTimeout(`https://cosmos-rest.publicnode.com${endpoint}`);
    if (res.ok) return await res.json();
  } catch {
    // try fallback
  }
  try {
    const res = await fetchWithTimeout(`https://rest.cosmos.directory/cosmoshub${endpoint}`);
    if (res.ok) return await res.json();
  } catch {
    // non-fatal
  }
  return null;
}

/**
 * Cosmos Hub ATOM balance fetcher using public node REST API.
 * Includes liquid bank balance, active delegations (staked),
 * unbonding delegations, and accrued staking rewards.
 */
async function fetchCosmosBalance(address: string): Promise<string> {
  const encodedAddr = encodeURIComponent(address);

  // Fetch liquid balance, staked delegations, unbonding, and rewards in parallel
  const [bankData, delegationsData, unbondingData, rewardsData] = await Promise.all([
    fetchCosmosEndpoint(`/cosmos/bank/v1beta1/balances/${encodedAddr}`),
    fetchCosmosEndpoint(`/cosmos/staking/v1beta1/delegations/${encodedAddr}`),
    fetchCosmosEndpoint(`/cosmos/staking/v1beta1/delegators/${encodedAddr}/unbonding_delegations`),
    fetchCosmosEndpoint(`/cosmos/distribution/v1beta1/delegators/${encodedAddr}/rewards`),
  ]);

  if (!bankData && !delegationsData && !unbondingData && !rewardsData) {
    throw new Error('Cosmos Hub API unreachable');
  }

  let totalUatom = 0n;

  // 1. Liquid bank balance
  if (bankData?.balances && Array.isArray(bankData.balances)) {
    const atomEntry = bankData.balances.find((b: { denom: string; amount: string }) => b.denom === 'uatom');
    if (atomEntry?.amount) {
      totalUatom += BigInt(atomEntry.amount);
    }
  }

  // 2. Active delegations (staked ATOM)
  if (delegationsData?.delegation_responses && Array.isArray(delegationsData.delegation_responses)) {
    for (const del of delegationsData.delegation_responses) {
      if (del.balance?.denom === 'uatom' && del.balance?.amount) {
        totalUatom += BigInt(del.balance.amount);
      }
    }
  }

  // 3. Unbonding delegations
  if (unbondingData?.unbonding_responses && Array.isArray(unbondingData.unbonding_responses)) {
    for (const unb of unbondingData.unbonding_responses) {
      if (Array.isArray(unb.entries)) {
        for (const entry of unb.entries) {
          if (entry.balance) {
            totalUatom += BigInt(entry.balance);
          }
        }
      }
    }
  }

  // 4. Staking rewards
  if (rewardsData?.total && Array.isArray(rewardsData.total)) {
    for (const tot of rewardsData.total) {
      if (tot.denom === 'uatom' && tot.amount) {
        const intPart = String(tot.amount).split('.')[0] || '0';
        if (/^\d+$/.test(intPart)) {
          totalUatom += BigInt(intPart);
        }
      }
    }
  }

  return formatUnits(totalUatom, 6);
}

/**
 * Sui Network SUI balance fetcher using Sui GraphQL (primary) with JSON-RPC fallback.
 * Includes liquid balance and staked SUI (StakedSui principal).
 */
async function fetchSuiBalance(address: string): Promise<string> {
  // 1. Primary: Sui GraphQL endpoint
  try {
    let totalMist = 0n;
    let cursor: string | null = null;
    let hasNextPage = true;
    let liquidAdded = false;

    const query = `query($addr: SuiAddress!, $cursor: String) {
      address(address: $addr) {
        balance(coinType: "0x2::sui::SUI") { totalBalance }
        objects(filter: { type: "0x3::staking_pool::StakedSui" }, first: 50, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            contents { json }
          }
        }
      }
    }`;

    while (hasNextPage) {
      const res = await fetchWithTimeout(SUI_GRAPHQL_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables: { addr: address, cursor } }),
      });

      if (!res.ok) {
        throw new Error(`Sui GraphQL error (${res.status})`);
      }

      const payload = await res.json();
      if (payload.errors?.length || !payload.data) {
        throw new Error(payload.errors?.[0]?.message || 'Sui GraphQL query failed');
      }

      const addrData = payload.data.address;
      if (!addrData) {
        return '0';
      }

      if (!liquidAdded && addrData.balance?.totalBalance) {
        totalMist += BigInt(addrData.balance.totalBalance);
        liquidAdded = true;
      }

      const nodes = addrData.objects?.nodes;
      if (Array.isArray(nodes)) {
        for (const node of nodes) {
          const principal = node?.contents?.json?.principal;
          if (principal) {
            totalMist += BigInt(principal);
          }
        }
      }

      const pageInfo = addrData.objects?.pageInfo;
      hasNextPage = Boolean(pageInfo?.hasNextPage && pageInfo?.endCursor);
      cursor = pageInfo?.endCursor || null;
    }

    return formatUnits(totalMist, 9);
  } catch {
    // Fallback to legacy JSON-RPC endpoints if GraphQL fails
  }

  // 2. Fallback: JSON-RPC
  const fetchRpc = async (endpoint: string, method: string, params: any[]) => {
    try {
      const res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method,
          params,
          id: 1,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.error) return null;
      return data.result;
    } catch {
      return null;
    }
  };

  let balanceResult: any = null;
  let stakesResult: any = null;

  for (const endpoint of SUI_RPC_ENDPOINTS) {
    const [bal, stakes] = await Promise.all([
      fetchRpc(endpoint, 'suix_getBalance', [address, '0x2::sui::SUI']),
      fetchRpc(endpoint, 'suix_getStakes', [address]),
    ]);
    if (bal !== null || stakes !== null) {
      balanceResult = bal;
      stakesResult = stakes;
      break;
    }
  }

  if (balanceResult === null && stakesResult === null) {
    throw new Error('Sui RPC node unreachable');
  }

  let totalMist = 0n;

  // 1. Liquid SUI balance
  if (balanceResult?.totalBalance) {
    totalMist += BigInt(balanceResult.totalBalance);
  }

  // 2. Staked SUI (principal + accrued rewards)
  if (Array.isArray(stakesResult)) {
    for (const pool of stakesResult) {
      if (Array.isArray(pool.stakes)) {
        for (const stake of pool.stakes) {
          if (stake.status !== 'Unstaked') {
            const principal = BigInt(stake.principal || '0');
            const reward = BigInt(stake.estimatedReward || '0');
            totalMist += principal + reward;
          }
        }
      }
    }
  }

  return formatUnits(totalMist, 9);
}

export interface OnChainBalanceResult {
  assetId: string;
  symbol: string;
  name?: string;
  quantity: string;
  network?: string;
  coingeckoId?: string;
  iconUrl?: string;
}

export interface CardanoAccountResult {
  adaQuantity: string;
  assets: OnChainBalanceResult[];
}

function decodeCardanoAssetName(hex: string): string {
  if (!hex) return '';
  try {
    let str = '';
    for (let i = 0; i < hex.length; i += 2) {
      const code = parseInt(hex.substring(i, i + 2), 16);
      if (code >= 32 && code <= 126) {
        str += String.fromCharCode(code);
      }
    }
    return str.trim() || hex;
  } catch {
    return hex;
  }
}

interface RawCardanoAsset {
  policyId: string;
  assetNameHex: string;
  assetName: string;
  decimals: number;
  quantity: string;
}

function mapCardanoAssets(rawAssets: RawCardanoAsset[]): OnChainBalanceResult[] {
  const assetResults: OnChainBalanceResult[] = [];
  for (const item of rawAssets) {
    const rawQty = BigInt(item.quantity || '0');
    if (rawQty <= 0n) continue;
    const decimals = typeof item.decimals === 'number' ? item.decimals : 0;
    const formattedQty = formatUnits(rawQty, decimals);

    const decodedSymbol = item.assetName || decodeCardanoAssetName(item.assetNameHex || '');
    const cleanSymbol = decodedSymbol.trim().toUpperCase() || 'TOKEN';
    const aliasKey = decodedSymbol.trim().toLowerCase();
    const known = COMMON_ASSET_ALIASES[aliasKey] || COMMON_ASSET_ALIASES[item.policyId.toLowerCase()];

    if (known) {
      assetResults.push({
        assetId: known.id,
        symbol: known.symbol,
        name: known.name,
        quantity: formattedQty,
        network: 'Cardano',
        coingeckoId: known.coingeckoId,
        iconUrl: known.iconUrl,
      });
    } else {
      const safeSymbolId = cleanSymbol.toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const assetId = `cardano-${item.policyId.slice(0, 8)}-${safeSymbolId}`;
      assetResults.push({
        assetId,
        symbol: cleanSymbol,
        name: cleanSymbol,
        quantity: formattedQty,
        network: 'Cardano',
      });
    }
  }
  return assetResults;
}

/**
 * Cardano ADA & Native Tokens fetcher.
 * Uses same-origin serverless proxy /api/cardano-balance (to bypass browser CORS restrictions),
 * and falls back to direct Koios in non-browser / Node environments.
 * Automatically aggregates wallet-wide delegated stake, rewards, and fungible native assets.
 */
export async function fetchCardanoAccount(address: string): Promise<CardanoAccountResult> {
  const cleanAddr = address.trim();

  // 1. Try same-origin serverless endpoint if running in browser
  if (typeof window !== 'undefined') {
    try {
      const res = await fetchWithTimeout(`/api/cardano-balance?address=${encodeURIComponent(cleanAddr)}`);
      if (res.ok) {
        const data = await res.json();
        const lovelace = BigInt(data.lovelace || data.balance || '0');
        const adaQuantity = formatUnits(lovelace, 6);
        const rawAssets: RawCardanoAsset[] = Array.isArray(data.assets) ? data.assets : [];
        return { adaQuantity, assets: mapCardanoAssets(rawAssets) };
      }
    } catch {
      // Fallback to direct request
    }
  }

  // 2. Direct Koios REST call (works in Node.js / serverless / tests)
  const isStakeAddr = cleanAddr.startsWith('stake1');
  let lovelaceStr = '0';
  const rawAssets: RawCardanoAsset[] = [];

  if (isStakeAddr) {
    const [acctRes, assetsRes] = await Promise.all([
      fetchWithTimeout('https://api.koios.rest/api/v1/account_info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ _stake_addresses: [cleanAddr] }),
      }),
      fetchWithTimeout('https://api.koios.rest/api/v1/account_assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ _stake_addresses: [cleanAddr] }),
      }),
    ]);

    if (!acctRes.ok) {
      throw new Error(`Cardano Koios API error (${acctRes.status})`);
    }

    const acctList = await acctRes.json();
    const assetsList = assetsRes.ok ? await assetsRes.json() : [];

    const acct = Array.isArray(acctList) && acctList.length > 0 ? acctList[0] : null;
    lovelaceStr = acct ? (acct.total_balance || acct.controlled_total_stake || '0') : '0';

    if (Array.isArray(assetsList)) {
      for (const item of assetsList) {
        const qty = String(item.quantity || '0');
        if (qty === '0') continue;
        const decimals = typeof item.decimals === 'number' ? item.decimals : 0;
        if (qty === '1' && decimals === 0) continue; // Skip NFTs

        rawAssets.push({
          policyId: item.policy_id,
          assetNameHex: item.asset_name,
          assetName: decodeCardanoAssetName(item.asset_name),
          decimals,
          quantity: qty,
        });
      }
    }
  } else {
    const addrRes = await fetchWithTimeout('https://api.koios.rest/api/v1/address_info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ _addresses: [cleanAddr] }),
    });

    if (!addrRes.ok) {
      throw new Error(`Cardano Koios API error (${addrRes.status})`);
    }

    const addrList = await addrRes.json();
    if (Array.isArray(addrList) && addrList.length > 0) {
      const addrInfo = addrList[0];
      const stakeAddress = addrInfo.stake_address;
      lovelaceStr = addrInfo.balance || '0';

      if (stakeAddress) {
        const [acctRes, assetsRes] = await Promise.all([
          fetchWithTimeout('https://api.koios.rest/api/v1/account_info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ _stake_addresses: [stakeAddress] }),
          }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
          fetchWithTimeout('https://api.koios.rest/api/v1/account_assets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ _stake_addresses: [stakeAddress] }),
          }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        ]);

        const acct = Array.isArray(acctRes) && acctRes.length > 0 ? acctRes[0] : null;
        if (acct && acct.total_balance) {
          lovelaceStr = acct.total_balance;
        }

        if (Array.isArray(assetsRes) && assetsRes.length > 0) {
          for (const item of assetsRes) {
            const qty = String(item.quantity || '0');
            if (qty === '0') continue;
            const decimals = typeof item.decimals === 'number' ? item.decimals : 0;
            if (qty === '1' && decimals === 0) continue;

            rawAssets.push({
              policyId: item.policy_id,
              assetNameHex: item.asset_name,
              assetName: decodeCardanoAssetName(item.asset_name),
              decimals,
              quantity: qty,
            });
          }
        }
      }

      if (rawAssets.length === 0 && Array.isArray(addrInfo.utxo_set)) {
        const aggMap = new Map<string, { policyId: string; assetNameHex: string; decimals: number; quantity: bigint }>();
        for (const utxo of addrInfo.utxo_set) {
          if (!Array.isArray(utxo.asset_list)) continue;
          for (const item of utxo.asset_list) {
            const key = `${item.policy_id}:${item.asset_name}`;
            const current = aggMap.get(key);
            const itemQty = BigInt(item.quantity || '0');
            if (current) {
              current.quantity += itemQty;
            } else {
              aggMap.set(key, {
                policyId: item.policy_id,
                assetNameHex: item.asset_name,
                decimals: typeof item.decimals === 'number' ? item.decimals : 0,
                quantity: itemQty,
              });
            }
          }
        }

        for (const item of aggMap.values()) {
          const qtyStr = item.quantity.toString();
          if (qtyStr === '0') continue;
          if (qtyStr === '1' && item.decimals === 0) continue;

          rawAssets.push({
            policyId: item.policyId,
            assetNameHex: item.assetNameHex,
            assetName: decodeCardanoAssetName(item.assetNameHex),
            decimals: item.decimals,
            quantity: qtyStr,
          });
        }
      }
    }
  }

  const adaLovelace = BigInt(lovelaceStr || '0');
  const adaQuantity = formatUnits(adaLovelace, 6);
  return { adaQuantity, assets: mapCardanoAssets(rawAssets) };
}

export interface OnChainAccountBalancesResult {
  balances: OnChainBalanceResult[];
  tokenScanComplete: boolean;
}

/**
 * Fetches current on-chain balances and reports whether token enumeration completed cleanly.
 */
export async function fetchOnChainAccountBalances(
  chain: SupportedChain,
  address: string,
  extraContracts: string[] = []
): Promise<OnChainAccountBalancesResult> {
  const results: OnChainBalanceResult[] = [];
  let tokenScanComplete = true;
  const cleanAddr = address.trim();

  switch (chain) {
    case 'bitcoin': {
      const btcQty = await fetchBitcoinBalance(cleanAddr);
      results.push({
        assetId: 'bitcoin',
        symbol: 'BTC',
        quantity: btcQty,
      });
      break;
    }

    case 'base': {
      let ethQty: string | null = null;
      for (const ep of BASE_RPC_ENDPOINTS) {
        try {
          ethQty = await fetchEvmNativeBalance(ep, cleanAddr);
          break;
        } catch {
          // try fallback RPC
        }
      }
      if (ethQty === null) {
        throw new Error('Base RPC nodes unreachable');
      }
      results.push({
        assetId: 'ethereum-base',
        symbol: 'ETH',
        name: 'Ethereum (Base)',
        quantity: ethQty,
        network: 'Base',
      });

      // Fetch all Base ERC-20 tokens (30+ popular tokens + any extra contract addresses)
      try {
        const tokenRes = await fetchBaseTokens(cleanAddr, extraContracts);
        results.push(...tokenRes.results);
        tokenScanComplete = tokenRes.scanComplete;
      } catch (err) {
        tokenScanComplete = false;
        console.warn('Failed to fetch Base ERC-20 tokens', err);
      }
      break;
    }

    case 'ethereum': {
      let ethQty: string | null = null;
      for (const ep of ETHEREUM_RPC_ENDPOINTS) {
        try {
          ethQty = await fetchEvmNativeBalance(ep, cleanAddr);
          break;
        } catch {
          // try fallback RPC
        }
      }
      if (ethQty === null) {
        throw new Error('Ethereum RPC nodes unreachable');
      }
      results.push({
        assetId: 'ethereum',
        symbol: 'ETH',
        quantity: ethQty,
        network: 'Ethereum',
      });
      break;
    }

    case 'cosmos': {
      const atomQty = await fetchCosmosBalance(cleanAddr);
      results.push({
        assetId: 'cosmos',
        symbol: 'ATOM',
        quantity: atomQty,
        network: 'Cosmos',
      });
      break;
    }

    case 'sui': {
      const suiQty = await fetchSuiBalance(cleanAddr);
      results.push({
        assetId: 'sui',
        symbol: 'SUI',
        quantity: suiQty,
        network: 'Sui',
      });
      break;
    }

    case 'cardano': {
      const cardanoData = await fetchCardanoAccount(cleanAddr);
      results.push({
        assetId: 'cardano',
        symbol: 'ADA',
        name: 'Cardano',
        quantity: cardanoData.adaQuantity,
        network: 'Cardano',
        coingeckoId: 'cardano',
        iconUrl: 'https://coin-images.coingecko.com/coins/images/975/thumb/cardano.png',
      });
      for (const asset of cardanoData.assets) {
        results.push(asset);
      }
      break;
    }
  }

  return { balances: results, tokenScanComplete };
}

/**
 * Main dispatcher: fetches current on-chain balances for a given chain and address
 */
export async function fetchOnChainBalances(
  chain: SupportedChain,
  address: string,
  extraContracts: string[] = []
): Promise<OnChainBalanceResult[]> {
  const { balances } = await fetchOnChainAccountBalances(chain, address, extraContracts);
  return balances;
}
