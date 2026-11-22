import { describe, it, expect } from 'vitest';
import { calculatePortfolioSummary } from '../core/portfolio';
import { DecryptedVault, PriceRecord } from '../core/models';
import { formatCurrency, formatCrypto, formatPercentage } from '../core/decimal';

describe('Decimal Accounting & FIFO Calculation', () => {
  it('formats currency, crypto, and percentages accurately with masking support', () => {
    expect(formatCurrency('1234567.89', 'USD')).toBe('$1,234,567.89');
    expect(formatCurrency('0.000045', 'USD')).toBe('$0.0000');
    expect(formatCurrency('1234.50', 'USD', true)).toBe('••••••');

    expect(formatCrypto('0.45000000')).toBe('0.45');
    expect(formatCrypto('12.3456789012')).toBe('12.3456789');
    expect(formatCrypto('10.00000000', 8, true)).toBe('••••••');

    expect(formatPercentage('12.345')).toBe('+12.35%');
    expect(formatPercentage('0')).toBe('0.00%');
    expect(formatPercentage('45.23', false, false)).toBe('45.23%');
    expect(formatPercentage('-4.567')).toBe('-4.57%');
    expect(formatPercentage('5.0', true)).toBe('••••••');
  });

  it('computes 24h change value relative to 24h-ago value rather than current value', () => {
    const mockVault: DecryptedVault = {
      revision: 1,
      settings: {
        currency: 'USD',
        privacyMode: 'standard',
        autoLockMinutes: 15,
        theme: 'dark',
        hideZeroBalances: true,
      },
      accounts: [{ id: 'acc1', name: 'Cold', type: 'cold_storage', createdAt: '2026-01-01' }],
      transactions: [
        {
          id: 'tx1',
          type: 'buy',
          accountId: 'acc1',
          assetId: 'bitcoin',
          quantity: '1',
          unitPrice: '5000',
          quoteCurrency: 'USD',
          feeAmount: '0',
          feeAssetId: 'USD',
          occurredAt: '2026-01-01T10:00:00Z',
        },
      ],
      manualPrices: {},
      lastSavedAt: '2026-01-01T10:00:00Z',
    };

    const mockPrices: Record<string, PriceRecord> = {
      bitcoin: {
        price: '10000',
        change24h: '100',
        lastUpdated: Date.now(),
        source: 'live',
      },
    };

    const summary = calculatePortfolioSummary(mockVault, mockPrices);
    expect(summary.totalValue).toBe('10000');
    expect(summary.total24hChangeValue).toBe('5000');
    expect(summary.total24hChangePercentage).toBe('100');
  });

  it('accurately computes FIFO cost basis and unrealized PnL across buys and sells', () => {
    const mockVault: DecryptedVault = {
      revision: 1,
      settings: {
        currency: 'USD',
        privacyMode: 'standard',
        autoLockMinutes: 15,
        theme: 'dark',
        hideZeroBalances: true,
      },
      accounts: [
        { id: 'acc1', name: 'Cold Wallet', type: 'cold_storage', createdAt: '2026-01-01' },
      ],
      transactions: [
        // Buy 1 BTC at $50,000
        {
          id: 'tx1',
          type: 'buy',
          accountId: 'acc1',
          assetId: 'bitcoin',
          quantity: '1.00000000',
          unitPrice: '50000.00',
          quoteCurrency: 'USD',
          feeAmount: '10.00',
          feeAssetId: 'USD',
          occurredAt: '2026-01-01T10:00:00Z',
        },
        // Buy 1 BTC at $60,000
        {
          id: 'tx2',
          type: 'buy',
          accountId: 'acc1',
          assetId: 'bitcoin',
          quantity: '1.00000000',
          unitPrice: '60000.00',
          quoteCurrency: 'USD',
          feeAmount: '10.00',
          feeAssetId: 'USD',
          occurredAt: '2026-01-02T10:00:00Z',
        },
        // Sell 1.5 BTC at $70,000 (consumes 1.0 from lot 1 and 0.5 from lot 2)
        {
          id: 'tx3',
          type: 'sell',
          accountId: 'acc1',
          assetId: 'bitcoin',
          quantity: '1.50000000',
          unitPrice: '70000.00',
          quoteCurrency: 'USD',
          feeAmount: '15.00',
          feeAssetId: 'USD',
          occurredAt: '2026-01-03T10:00:00Z',
        },
      ],
      manualPrices: {},
      lastSavedAt: '2026-01-03T12:00:00Z',
    };

    const mockPrices: Record<string, PriceRecord> = {
      bitcoin: {
        price: '80000.00',
        change24h: '5.00',
        lastUpdated: Date.now(),
        source: 'live',
      },
    };

    const summary = calculatePortfolioSummary(mockVault, mockPrices);
    expect(summary.assets.length).toBe(1);

    const btc = summary.assets[0];
    // Remaining quantity should be 0.5 BTC (from lot 2)
    expect(btc.totalQuantity).toBe('0.5');
    // Total value: 0.5 * 80000 = $40,000
    expect(btc.totalValue).toBe('40000');

    // Remaining cost basis: 0.5 of lot 2 (0.5 * 60,000 + half of $10 fee = 30,000 + 5 = 30,005)
    expect(btc.totalCostBasis).toBe('30005');
    // Unrealized PnL: 40,000 - 30,005 = 9,995
    expect(btc.unrealizedPnL).toBe('9995');
  });
});
