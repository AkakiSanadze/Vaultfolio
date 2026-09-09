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

export function validateAddress(chain: SupportedChain, address: string): boolean {
  if (!address || typeof address !== 'string') return false;
  const trimmed = address.trim();

  switch (chain) {
    case 'bitcoin':
      // Bitcoin: Legacy (1...), P2SH (3...), SegWit (bc1q...), Taproot (bc1p...)
      return /^(bc1[a-zA-HJ-NP-Z0-9]{8,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(trimmed);

    case 'ethereum':
    case 'base':
      // EVM: 0x followed by 40 hex characters
      return /^0x[a-fA-F0-9]{40}$/.test(trimmed);

    case 'cosmos':
      // Cosmos Hub: cosmos1 followed by bech32 chars
      return /^cosmos1[a-z0-9]{38,58}$/.test(trimmed);

    case 'sui':
      // Sui: 0x followed by 64 hex characters (sometimes shorter or 66 total)
      return /^0x[a-fA-F0-9]{2,64}$/.test(trimmed);

    case 'cardano':
      // Cardano: addr1 followed by bech32
      return /^addr1[a-z0-9]{50,105}$/.test(trimmed);

    default:
      return trimmed.length > 5;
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

/**
 * Cosmos Hub ATOM balance fetcher using public node REST API
 */
async function fetchCosmosBalance(address: string): Promise<string> {
  const res = await fetch(
    `https://cosmos-rest.publicnode.com/cosmos/bank/v1beta1/balances/${encodeURIComponent(address)}`
  );
  if (!res.ok) {
    throw new Error(`Cosmos API error (${res.status})`);
  }
  const data = await res.json();
  const balances: Array<{ denom: string; amount: string }> = data.balances || [];
  const atomEntry = balances.find((b) => b.denom === 'uatom');
  if (!atomEntry) return '0';

  const uatom = BigInt(atomEntry.amount || '0');
  return formatUnits(uatom, 6);
}

/**
 * Sui Network SUI balance fetcher using public node JSON-RPC
 */
async function fetchSuiBalance(address: string): Promise<string> {
  const res = await fetch('https://sui-rpc.publicnode.com', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'suix_getBalance',
      params: [address, '0x2::sui::SUI'],
      id: 1,
    }),
  });

  if (!res.ok) {
    throw new Error(`Sui RPC error (${res.status})`);
  }
  const data = await res.json();
  if (data.error) {
    throw new Error(data.error.message || 'Sui RPC call failed');
  }

  const mist = BigInt(data.result?.totalBalance || '0');
  return formatUnits(mist, 9);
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
