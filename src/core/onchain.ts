import { SupportedChain } from './models';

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
    } else if (rawLower.startsWith('addr1')) {
      detectedChain = 'cardano';
    } else if (rawLower.startsWith('0x')) {
      if (rawLower.length === 42) {
        detectedChain = hintChain === 'ethereum' ? 'ethereum' : 'base';
      } else if (rawLower.length > 60) {
        detectedChain = 'sui';
      }
    }
  }

  // Lowercase Bech32 addresses (Bitcoin bc1, Cosmos cosmos1, Cardano addr1)
  if (rawLower.startsWith('bc1') || rawLower.startsWith('cosmos1') || rawLower.startsWith('addr1')) {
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
      // Cardano: addr1 followed by bech32
      return /^addr1[a-z0-9]{50,105}$/.test(cleanAddr.toLowerCase());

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

/**
 * Bitcoin balance fetcher using public mempool.space REST API
 */
async function fetchBitcoinBalance(address: string): Promise<string> {
  const res = await fetch(`https://mempool.space/api/address/${encodeURIComponent(address)}`);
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
  const res = await fetch(rpcUrl, {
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

/**
 * Base ERC-20 USDC balance fetcher using eth_call
 */
async function fetchBaseUsdcBalance(address: string): Promise<string> {
  const usdcBaseContract = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
  const cleanAddr = address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const dataPayload = `0x70a08231${cleanAddr}`;

  const res = await fetch('https://mainnet.base.org', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'eth_call',
      params: [{ to: usdcBaseContract, data: dataPayload }, 'latest'],
      id: 2,
    }),
  });

  if (!res.ok) return '0';
  const data = await res.json();
  if (data.error || !data.result) return '0';

  const rawUnits = BigInt(data.result);
  return formatUnits(rawUnits, 6);
}

async function fetchCosmosEndpoint(endpoint: string): Promise<any> {
  try {
    const res = await fetch(`https://cosmos-rest.publicnode.com${endpoint}`);
    if (res.ok) return await res.json();
  } catch {
    // try fallback
  }
  try {
    const res = await fetch(`https://rest.cosmos.directory/cosmoshub${endpoint}`);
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
        const intVal = BigInt(Math.floor(parseFloat(tot.amount)));
        totalUatom += intVal;
      }
    }
  }

  return formatUnits(totalUatom, 6);
}

/**
 * Sui Network SUI balance fetcher using public node JSON-RPC.
 * Includes liquid balance (suix_getBalance) and staked SUI (suix_getStakes: principal + estimated rewards).
 */
async function fetchSuiBalance(address: string): Promise<string> {
  const fetchRpc = async (method: string, params: any[]) => {
    try {
      const res = await fetch('https://sui-rpc.publicnode.com', {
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

  const [balanceResult, stakesResult] = await Promise.all([
    fetchRpc('suix_getBalance', [address, '0x2::sui::SUI']),
    fetchRpc('suix_getStakes', [address]),
  ]);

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

/**
 * Cardano ADA balance fetcher using public Koios REST API
 */
async function fetchCardanoBalance(address: string): Promise<string> {
  const res = await fetch('https://api.koios.rest/api/v1/address_info', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      _addresses: [address],
    }),
  });

  if (!res.ok) {
    throw new Error(`Cardano Koios API error (${res.status})`);
  }

  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    return '0';
  }

  const lovelace = BigInt(list[0].balance || '0');
  return formatUnits(lovelace, 6);
}

export interface OnChainBalanceResult {
  assetId: string;
  symbol: string;
  quantity: string;
  network?: string;
}

/**
 * Main dispatcher: fetches current on-chain balances for a given chain and address
 */
export async function fetchOnChainBalances(
  chain: SupportedChain,
  address: string
): Promise<OnChainBalanceResult[]> {
  const results: OnChainBalanceResult[] = [];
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
      const ethQty = await fetchEvmNativeBalance('https://mainnet.base.org', cleanAddr);
      results.push({
        assetId: 'ethereum-base',
        symbol: 'ETH',
        quantity: ethQty,
        network: 'Base',
      });

      // Also check Base USDC token balance
      try {
        const usdcQty = await fetchBaseUsdcBalance(cleanAddr);
        results.push({
          assetId: 'usd-coin-base',
          symbol: 'USDC',
          quantity: usdcQty,
          network: 'Base',
        });
      } catch {
        // Non-fatal if USDC lookup fails
      }
      break;
    }

    case 'ethereum': {
      const ethQty = await fetchEvmNativeBalance('https://ethereum-rpc.publicnode.com', cleanAddr);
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
      const adaQty = await fetchCardanoBalance(cleanAddr);
      results.push({
        assetId: 'cardano',
        symbol: 'ADA',
        quantity: adaQty,
      });
      break;
    }
  }

  return results;
}
