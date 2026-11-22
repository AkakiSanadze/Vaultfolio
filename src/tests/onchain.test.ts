import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  validateAddress,
  getExplorerUrl,
  shortenAddress,
  fetchOnChainBalances,
  parseAndNormalizeAddress,
} from '../core/onchain';
import { fetchAssetPrices } from '../core/api';
import { getAccountAssetBalance } from '../core/portfolio';
import { DecryptedVault } from '../core/models';

describe('On-Chain Utilities & Address Validation', () => {
  it('parses and extracts addresses from URLs and URI schemes', () => {
    // Mempool standard URL
    const res1 = parseAndNormalizeAddress('https://mempool.space/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
    expect(res1?.address).toBe('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
    expect(res1?.chain).toBe('bitcoin');

    // Mempool with language code (/en/address/...)
    const res2 = parseAndNormalizeAddress('https://mempool.space/en/address/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq');
    expect(res2?.address).toBe('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq');
    expect(res2?.chain).toBe('bitcoin');

    // Bitcoin URI scheme with query parameters
    const res3 = parseAndNormalizeAddress('bitcoin:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa?amount=0.5');
    expect(res3?.address).toBe('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
    expect(res3?.chain).toBe('bitcoin');

    // Basescan URL
    const res4 = parseAndNormalizeAddress('https://basescan.org/address/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045');
    expect(res4?.address).toBe('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045');
    expect(res4?.chain).toBe('base');

    // Uppercase SegWit auto-lowercased
    const res5 = parseAndNormalizeAddress('BC1QAR0SRRR7XFKVY5L643LYDNW9RE59GTZZWF5MDQ');
    expect(res5?.address).toBe('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq');
    expect(res5?.chain).toBe('bitcoin');

    // Taproot address auto-detected
    const res6 = parseAndNormalizeAddress('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0');
    expect(res6?.address).toBe('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0');
    expect(res6?.chain).toBe('bitcoin');
  });

  it('validates Bitcoin addresses and explorer URLs correctly', () => {
    // Legacy Genesis address
    expect(validateAddress('bitcoin', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe(true);
    // SegWit bc1q
    expect(validateAddress('bitcoin', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toBe(true);
    // Uppercase SegWit
    expect(validateAddress('bitcoin', 'BC1QAR0SRRR7XFKVY5L643LYDNW9RE59GTZZWF5MDQ')).toBe(true);
    // Taproot bc1p
    expect(validateAddress('bitcoin', 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0')).toBe(true);
    // Full Mempool URL
    expect(validateAddress('bitcoin', 'https://mempool.space/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe(true);
    // Invalid
    expect(validateAddress('bitcoin', '0x71C7656EC7ab88b098defB751B7401B5f6d8976F')).toBe(false);
    expect(validateAddress('bitcoin', 'not-a-bitcoin-address')).toBe(false);
  });

  it('validates Ethereum and Base EVM addresses correctly', () => {
    const evmAddr = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
    expect(validateAddress('ethereum', evmAddr)).toBe(true);
    expect(validateAddress('base', evmAddr)).toBe(true);

    // Invalid EVM addresses
    expect(validateAddress('ethereum', '0x123')).toBe(false);
    expect(validateAddress('base', 'cosmos1hsk6jryyqjfhp5dhc55tc9jtckygx0e86ehscq')).toBe(false);
  });

  it('validates Cosmos Hub (ATOM) addresses correctly', () => {
    const cosmosAddr = 'cosmos1hsk6jryyqjfhp5dhc55tc9jtckygx0e86ehscq';
    expect(validateAddress('cosmos', cosmosAddr)).toBe(true);
    expect(validateAddress('cosmos', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045')).toBe(false);
  });

  it('validates Sui Network addresses correctly', () => {
    const suiAddr = '0x2035a2efb3decc8be7ab7ff1cb19bc25584ebf32b84dc744f4d2f1f5ef0d27ad';
    expect(validateAddress('sui', suiAddr)).toBe(true);
    expect(validateAddress('sui', 'sui1notanaddress')).toBe(false);
  });

  it('validates Cardano addresses correctly', () => {
    const adaAddr = 'addr1q9r2q983d9w5m8z6cvg3tcfk9vfx8m7wh3r478pydf96yv8p2k20h8j4w0t9978g94e50z7vsq0p5d8g2a6z6vsm2g8s2k';
    expect(validateAddress('cardano', adaAddr)).toBe(true);
    expect(validateAddress('cardano', '0x123')).toBe(false);
  });

  it('generates correct explorer URLs for all 6 chains', () => {
    expect(getExplorerUrl('bitcoin', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe(
      'https://mempool.space/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'
    );
    expect(getExplorerUrl('base', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045')).toBe(
      'https://basescan.org/address/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'
    );
    expect(getExplorerUrl('ethereum', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045')).toBe(
      'https://etherscan.io/address/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'
    );
    expect(getExplorerUrl('cosmos', 'cosmos1hsk6jryyqjfhp5dhc55tc9jtckygx0e86ehscq')).toBe(
      'https://mintscan.io/cosmos/address/cosmos1hsk6jryyqjfhp5dhc55tc9jtckygx0e86ehscq'
    );
    expect(getExplorerUrl('sui', '0x2035a2efb3decc8be7ab7ff1cb19bc25584ebf32b84dc744f4d2f1f5ef0d27ad')).toBe(
      'https://suiscan.xyz/mainnet/account/0x2035a2efb3decc8be7ab7ff1cb19bc25584ebf32b84dc744f4d2f1f5ef0d27ad'
    );
    expect(getExplorerUrl('cardano', 'addr1xyz')).toBe('https://cardanoscan.io/address/addr1xyz');
  });

  it('shortens addresses for display correctly', () => {
    expect(shortenAddress('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045')).toBe('0xd8dA...6045');
    expect(shortenAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe('1A1z...vfNa');
    expect(shortenAddress('short')).toBe('short');
  });
});

describe('FIFO Accounting & Account Balances Calculation', () => {
  it('correctly computes balance across buys, sells, and transfers', () => {
    const mockVault: DecryptedVault = {
      revision: 1,
      settings: {
        currency: 'USD',
        privacyMode: 'standard',
        autoLockMinutes: 15,
        theme: 'system',
        hideZeroBalances: false,
      },
      accounts: [
        { id: 'acc_1', name: 'Cold Storage', type: 'hardware', createdAt: '2026-01-01' },
        { id: 'acc_2', name: 'Hot Wallet', type: 'hot_wallet', createdAt: '2026-01-01' },
      ],
      transactions: [
        {
          id: 'tx_1',
          type: 'initial_balance',
          accountId: 'acc_1',
          assetId: 'bitcoin',
          quantity: '2.5',
          unitPrice: '60000',
          quoteCurrency: 'USD',
          feeAmount: '0',
          feeAssetId: 'USD',
          occurredAt: '2026-01-01T10:00:00Z',
        },
        {
          id: 'tx_2',
          type: 'transfer',
          accountId: 'acc_1',
          toAccountId: 'acc_2',
          assetId: 'bitcoin',
          quantity: '0.5',
          unitPrice: '62000',
          quoteCurrency: 'USD',
          feeAmount: '0',
          feeAssetId: 'USD',
          occurredAt: '2026-01-02T10:00:00Z',
        },
        {
          id: 'tx_3',
          type: 'sell',
          accountId: 'acc_2',
          assetId: 'bitcoin',
          quantity: '0.2',
          unitPrice: '65000',
          quoteCurrency: 'USD',
          feeAmount: '0',
          feeAssetId: 'USD',
          occurredAt: '2026-01-03T10:00:00Z',
        },
      ],
      manualPrices: {},
      lastSavedAt: '2026-01-03T10:00:00Z',
    };

    // acc_1 had 2.5, transferred 0.5 away -> 2.0
    const acc1Btc = getAccountAssetBalance(mockVault, 'acc_1', 'bitcoin');
    expect(acc1Btc.toString()).toBe('2');

    // acc_2 received 0.5, sold 0.2 -> 0.3
    const acc2Btc = getAccountAssetBalance(mockVault, 'acc_2', 'bitcoin');
    expect(acc2Btc.toString()).toBe('0.3');
  });
});

describe('On-Chain RPC Resilience (Mocked)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to secondary Sui RPC when primary node fails', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('sui-rpc.publicnode.com')) {
        throw new Error('Primary Sui RPC down');
      }
      const body = JSON.parse(String(init?.body || '{}'));
      if (body.method === 'suix_getBalance') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { totalBalance: '1500000000' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const balances = await fetchOnChainBalances('sui', '0x8f8ea04f3b751533db8b8da0a40eba1ca8332a92680f058d83b9459d061aaa54');
    expect(balances).toHaveLength(1);
    expect(balances[0].symbol).toBe('SUI');
    expect(balances[0].quantity).toBe('1.5');
  });

  it('throws when all Ethereum RPC endpoints fail instead of returning 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network down')));
    await expect(
      fetchOnChainBalances('ethereum', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045')
    ).rejects.toThrow('Ethereum RPC nodes unreachable');
  });
});

const runLiveRpc = process.env.RUN_LIVE_RPC_TESTS === '1';

describe.runIf(runLiveRpc)('Live RPC Node Connection Test', () => {
  it('successfully queries Bitcoin Genesis address via Mempool REST API', async () => {
    // 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa has had at least 50 BTC since 2009
    const balances = await fetchOnChainBalances('bitcoin', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
    expect(balances.length).toBe(1);
    expect(balances[0].assetId).toBe('bitcoin');
    expect(balances[0].symbol).toBe('BTC');
    expect(parseFloat(balances[0].quantity)).toBeGreaterThanOrEqual(50);
  }, 15000);

  it('includes staked delegations in Cosmos Hub ATOM balance', async () => {
    const balances = await fetchOnChainBalances('cosmos', 'cosmos1qa6x6sl9lsw9neceqccndwnnnm50ldq82mjqpn');
    expect(balances.length).toBe(1);
    expect(balances[0].assetId).toBe('cosmos');
    expect(balances[0].symbol).toBe('ATOM');
    // Delegated > 1000 ATOM
    expect(parseFloat(balances[0].quantity)).toBeGreaterThan(1000);
  }, 15000);

  it('includes staked objects and rewards in Sui SUI balance', async () => {
    const balances = await fetchOnChainBalances('sui', '0x8f8ea04f3b751533db8b8da0a40eba1ca8332a92680f058d83b9459d061aaa54');
    expect(balances.length).toBe(1);
    expect(balances[0].assetId).toBe('sui');
    expect(balances[0].symbol).toBe('SUI');
    // Staked > 100 SUI
    expect(parseFloat(balances[0].quantity)).toBeGreaterThan(100);
  }, 15000);

  it('includes staked sVVV and pending rewards in Base VVV balance', async () => {
    // 0xD02EEF6CfF9cf07D1af73bC2a6edB5AB36A0869d is a top staker of Venice Token
    const balances = await fetchOnChainBalances('base', '0xD02EEF6CfF9cf07D1af73bC2a6edB5AB36A0869d');
    const vvv = balances.find((b) => b.assetId === 'venice-token');
    expect(vvv).toBeDefined();
    expect(vvv?.symbol).toBe('VVV');
    expect(parseFloat(vvv?.quantity || '0')).toBeGreaterThan(1000000);
  }, 20000);

  it('accurately identifies DIEM holders on Base', async () => {
    // 0xbB345D35450BF9Ee76F3D2cE214E8e7AC5e1071d holds DIEM
    const balances = await fetchOnChainBalances('base', '0xbB345D35450BF9Ee76F3D2cE214E8e7AC5e1071d');
    const diem = balances.find((b) => b.assetId === 'diem');
    expect(diem).toBeDefined();
    expect(diem?.symbol).toBe('DIEM');
    expect(parseFloat(diem?.quantity || '0')).toBeGreaterThan(100);
  }, 20000);

  it('includes wallet-wide staking and native tokens in Cardano balance', async () => {
    const balances = await fetchOnChainBalances('cardano', 'addr1q8xhrztpjl5fgatyu5zdzpdelytx6x3uyucqt5f0m0zkvr63zfhyjf75y0puvpwvdjskmfeqsufka5h3vfvw70cagyesxpv5el');
    const ada = balances.find((b) => b.assetId === 'cardano');
    expect(ada).toBeDefined();
    expect(ada?.symbol).toBe('ADA');
    expect(parseFloat(ada?.quantity || '0')).toBeGreaterThan(0);

    // Native token NIGHT is held in this wallet
    const night = balances.find((b) => b.symbol === 'NIGHT');
    expect(night).toBeDefined();
    expect(parseFloat(night?.quantity || '0')).toBeGreaterThan(10);

    // Verify NIGHT price is non-zero
    const priceRes = await fetchAssetPrices(['midnight-night'], 'targeted', 'USD');
    const nightPrice = parseFloat(priceRes.prices['midnight-night']?.price || '0');
    expect(nightPrice).toBeGreaterThan(0);
  }, 20000);
});

