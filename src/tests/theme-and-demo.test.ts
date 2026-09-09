import { describe, it, expect, beforeEach } from 'vitest';
import { getStoredTheme, applyTheme, cycleTheme } from '../core/theme';
import { getDemoAccounts, getDemoTransactions } from '../core/demoData';
import { calculatePortfolioSummary } from '../core/portfolio';
import { DecryptedVault, PriceRecord } from '../core/models';

if (typeof globalThis.localStorage === 'undefined') {
  let storageMap: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => storageMap[key] ?? null,
    setItem: (key: string, val: string) => {
      storageMap[key] = String(val);
    },
    removeItem: (key: string) => {
      delete storageMap[key];
    },
    clear: () => {
      storageMap = {};
    },
    key: (i: number) => Object.keys(storageMap)[i] ?? null,
    length: 0,
  };
}

if (typeof globalThis.document === 'undefined') {
  const attrs = new Map<string, string>();
  (globalThis as any).document = {
    documentElement: {
      getAttribute: (name: string) => attrs.get(name) ?? null,
      setAttribute: (name: string, val: string) => {
        attrs.set(name, String(val));
      },
      removeAttribute: (name: string) => {
        attrs.delete(name);
      },
    },
    querySelector: () => null,
  };
}



describe('Theme Management', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-theme-applied');
  });

  it('defaults to system theme when nothing is stored', () => {
    expect(getStoredTheme()).toBe('system');
  });

  it('cycles theme properly: system -> light -> dark -> system', () => {
    expect(cycleTheme('system')).toBe('light');
    expect(cycleTheme('light')).toBe('dark');
    expect(cycleTheme('dark')).toBe('system');
  });

  it('applies theme attributes to documentElement and saves to localStorage', () => {
    applyTheme('light');
    expect(localStorage.getItem('vaultfolio_theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme-applied')).toBe('light');

    applyTheme('dark');
    expect(localStorage.getItem('vaultfolio_theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme-applied')).toBe('dark');

    applyTheme('system');
    expect(localStorage.getItem('vaultfolio_theme')).toBe('system');
    expect(document.documentElement.getAttribute('data-theme')).toBe('system');
    // resolved is either 'dark' or 'light'
    const applied = document.documentElement.getAttribute('data-theme-applied');
    expect(applied === 'dark' || applied === 'light').toBe(true);
  });
});

describe('Demo Portfolio Data & Calculations', () => {
  it('provides rich realistic demo accounts and transactions', () => {
    const accounts = getDemoAccounts();
    expect(accounts.length).toBe(4);
    expect(accounts.map((a) => a.id)).toContain('acc_ledger');
    expect(accounts.map((a) => a.id)).toContain('acc_base');

    const transactions = getDemoTransactions();
    expect(transactions.length).toBeGreaterThanOrEqual(10);

    // Verify Base network assets are represented
    const baseTxs = transactions.filter((t) => t.network === 'Base');
    expect(baseTxs.length).toBeGreaterThanOrEqual(2);
    expect(baseTxs.some((t) => t.assetId === 'ethereum-base')).toBe(true);
    expect(baseTxs.some((t) => t.assetId === 'usd-coin-base')).toBe(true);

    // Verify transfers and sells are included
    expect(transactions.some((t) => t.type === 'transfer')).toBe(true);
    expect(transactions.some((t) => t.type === 'sell')).toBe(true);
  });

  it('successfully calculates portfolio summary from demo data', () => {
    const accounts = getDemoAccounts();
    const transactions = getDemoTransactions();

    const mockVault: DecryptedVault = {
      revision: 1,
      settings: {
        currency: 'USD',
        privacyMode: 'standard',
        autoLockMinutes: 15,
        theme: 'system',
        hideZeroBalances: true,
      },
      accounts,
      transactions,
      manualPrices: {},
      lastSavedAt: new Date().toISOString(),
    };

    const mockPrices: Record<string, PriceRecord> = {
      bitcoin: { price: '68000', change24h: '2.5', lastUpdated: Date.now(), source: 'live' },
      ethereum: { price: '3500', change24h: '-1.2', lastUpdated: Date.now(), source: 'live' },
      'ethereum-base': { price: '3500', change24h: '-1.2', lastUpdated: Date.now(), source: 'live' },
      'usd-coin-base': { price: '1.00', change24h: '0.01', lastUpdated: Date.now(), source: 'live' },
      solana: { price: '175', change24h: '4.8', lastUpdated: Date.now(), source: 'live' },
      cosmos: { price: '7.50', change24h: '1.1', lastUpdated: Date.now(), source: 'live' },
      sui: { price: '2.10', change24h: '5.6', lastUpdated: Date.now(), source: 'live' },
      'venice-token': { price: '0.45', change24h: '-3.2', lastUpdated: Date.now(), source: 'live' },
    };

    const summary = calculatePortfolioSummary(mockVault, mockPrices);
    expect(parseFloat(summary.totalValue)).toBeGreaterThan(0);
    expect(parseFloat(summary.totalCostBasis)).toBeGreaterThan(0);
    expect(summary.assets.length).toBeGreaterThanOrEqual(7);

    // Verify BTC total
    const btc = summary.assets.find((a) => a.assetId === 'bitcoin');
    expect(btc).toBeDefined();
    expect(parseFloat(btc!.totalQuantity)).toBe(0.65); // 0.35 + 0.30
  });
});
