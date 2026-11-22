import Decimal from 'decimal.js';
import {
  DecryptedVault,
  VaultMetadata,
  EncryptedVaultRecord,
  PriceRecord,
  Transaction,
  Account,
  UserSettings,
  CustomAssetMeta,
  COMMON_ASSET_ALIASES,
} from '../core/models';
import {
  generateSalt,
  generateVaultId,
  deriveKeyFromPassword,
  encryptPayload,
  decryptPayload,
  bufferToBase64,
  base64ToUint8Array,
  DEFAULT_PBKDF2_ITERATIONS,
} from '../core/crypto';
import {
  hasExistingVault,
  getVaultMetadata,
  getEncryptedRecord,
  saveVaultAtomic,
  requestPersistentStorage,
} from '../core/db';
import { fetchAssetPrices } from '../core/api';
import { verifyLicenseKey } from '../core/license';
import { getDemoAccounts, getDemoTransactions } from '../core/demoData';
import { applyTheme, getStoredTheme } from '../core/theme';
import {
  fetchOnChainAccountBalances,
  shortenAddress,
  CHAINS_CONFIG,
  parseAndNormalizeAddress,
  validateAddress,
} from '../core/onchain';
import { getAccountAssetBalance } from '../core/portfolio';


export interface AppState {
  isInitialized: boolean;
  hasVault: boolean;
  isUnlocked: boolean;
  isSaving: boolean;
  saveError: string | null;
  isMasked: boolean;
  isPro: boolean;
  autoLockCountdownSec: number;
  metadata: VaultMetadata | null;
  vault: DecryptedVault | null;
  prices: Record<string, PriceRecord>;
  priceStatus: 'live' | 'cache' | 'offline' | 'error';
  lastPriceUpdate: number | null;
}

type Subscriber = (state: AppState) => void;

class StateStore {
  private cryptoKey: CryptoKey | null = null;
  private subscribers: Set<Subscriber> = new Set();
  private broadcastChannel: BroadcastChannel | null = null;
  private autoLockInterval: number | null = null;
  private lastActivityTimestamp: number = Date.now();
  private priceRefreshInterval: number | null = null;
  private saveQueue: Promise<void> = Promise.resolve();

  private state: AppState = {
    isInitialized: false,
    hasVault: false,
    isUnlocked: false,
    isSaving: false,
    saveError: null,
    isMasked: false,
    isPro: false,
    autoLockCountdownSec: 900,
    metadata: null,
    vault: null,
    prices: {},
    priceStatus: 'offline',
    lastPriceUpdate: null,
  };

  constructor() {
    this.initBroadcastChannel();
    this.initActivityListeners();
  }

  public getState(): AppState {
    return { ...this.state };
  }

  public subscribe(fn: Subscriber): () => void {
    this.subscribers.add(fn);
    fn(this.getState());
    return () => {
      this.subscribers.delete(fn);
    };
  }

  private notify(): void {
    const currentState = this.getState();
    this.subscribers.forEach((fn) => fn(currentState));
  }

  private initBroadcastChannel(): void {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.broadcastChannel = new BroadcastChannel('vaultfolio_sync');
        this.broadcastChannel.onmessage = (event) => {
          if (event.data?.type === 'LOCK') {
            this.lockVault(false);
          } else if (event.data?.type === 'REVISION_UPDATE') {
            // Sibling tab updated vault
            if (this.state.isUnlocked) {
              this.reloadVaultFromDb();
            }
          }
        };
      } catch {
        // BroadcastChannel unsupported or restricted in context
      }
    }
  }

  private initActivityListeners(): void {
    const resetTimer = () => {
      this.lastActivityTimestamp = Date.now();
      if (this.state.vault) {
        this.state.autoLockCountdownSec = this.state.vault.settings.autoLockMinutes * 60;
      }
    };

    if (typeof window !== 'undefined') {
      ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'].forEach((event) => {
        window.addEventListener(event, resetTimer, { passive: true });
      });

      window.addEventListener('beforeunload', () => {
        // Do not keep unneeded memory
        this.cryptoKey = null;
      });
    }
  }

  public async init(): Promise<void> {
    await requestPersistentStorage();
    const exists = await hasExistingVault();
    const meta = exists ? await getVaultMetadata() : null;

    let isPro = false;
    if (meta?.licenseKey) {
      const res = await verifyLicenseKey(meta.licenseKey);
      isPro = res.valid;
    }

    this.state = {
      ...this.state,
      isInitialized: true,
      hasVault: exists,
      metadata: meta,
      isPro,
    };
    this.notify();
  }

  public async setupNewVault(password: string): Promise<void> {
    const salt = generateSalt();
    const vaultId = generateVaultId();
    const iterations = DEFAULT_PBKDF2_ITERATIONS;

    const key = await deriveKeyFromPassword(password, salt, iterations);
    this.cryptoKey = key;

    const defaultVault: DecryptedVault = {
      revision: 1,
      settings: {
        currency: 'USD',
        privacyMode: 'standard',
        autoLockMinutes: 15,
        theme: getStoredTheme(),
        hideZeroBalances: false,
      },
      accounts: [
        {
          id: 'acc_main',
          name: 'Primary Wallet',
          type: 'hot_wallet',
          createdAt: new Date().toISOString(),
          notes: 'Default personal wallet',
        },
        {
          id: 'acc_cold',
          name: 'Cold Storage',
          type: 'cold_storage',
          createdAt: new Date().toISOString(),
          notes: 'Hardware / offline storage',
        },
      ],
      transactions: [],
      manualPrices: {},
      lastSavedAt: new Date().toISOString(),
    };

    const aad = {
      formatVersion: 1,
      vaultId: vaultId,
      revision: 1,
    };

    const encrypted = await encryptPayload(JSON.stringify(defaultVault), key, aad);

    const meta: VaultMetadata = {
      id: 'config',
      formatVersion: 1,
      vaultId,
      salt: bufferToBase64(salt),
      iterations,
      revision: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const record: EncryptedVaultRecord = {
      id: 'portfolio_payload',
      iv: encrypted.iv,
      data: encrypted.ciphertext,
      revision: 1,
      updatedAt: new Date().toISOString(),
    };

    await saveVaultAtomic(meta, record);

    this.lastActivityTimestamp = Date.now();

    this.state = {
      ...this.state,
      hasVault: true,
      isUnlocked: true,
      isPro: false,
      saveError: null,
      prices: {},
      priceStatus: 'offline',
      lastPriceUpdate: null,
      metadata: meta,
      vault: defaultVault,
      autoLockCountdownSec: defaultVault.settings.autoLockMinutes * 60,
    };

    this.startTimers();
    this.notify();
    this.refreshPrices();
  }

  public async unlockVault(password: string): Promise<void> {
    const meta = await getVaultMetadata();
    const record = await getEncryptedRecord();

    if (!meta || !record) {
      throw new Error('Vault database records not found.');
    }

    const salt = base64ToUint8Array(meta.salt);
    const key = await deriveKeyFromPassword(password, salt, meta.iterations);

    const aad = {
      formatVersion: meta.formatVersion,
      vaultId: meta.vaultId,
      revision: record.revision,
    };

    const plaintext = await decryptPayload(
      {
        ciphertext: record.data,
        iv: record.iv,
      },
      key,
      aad
    );

    const decryptedVault: DecryptedVault = JSON.parse(plaintext);
    this.cryptoKey = key;

    // Normalize any legacy or alias assetId in existing transactions
    for (const tx of decryptedVault.transactions) {
      const lower = tx.assetId.toLowerCase();
      if (COMMON_ASSET_ALIASES[lower]) {
        tx.assetId = COMMON_ASSET_ALIASES[lower].id;
      }
    }

    let isPro = false;
    if (meta.licenseKey) {
      const res = await verifyLicenseKey(meta.licenseKey);
      isPro = res.valid;
    }

    this.lastActivityTimestamp = Date.now();

    this.state = {
      ...this.state,
      isUnlocked: true,
      metadata: meta,
      vault: decryptedVault,
      isPro,
      autoLockCountdownSec: decryptedVault.settings.autoLockMinutes * 60,
    };

    this.startTimers();
    if (decryptedVault.settings?.theme) {
      applyTheme(decryptedVault.settings.theme);
    }
    this.notify();
    this.refreshPrices();

    // Auto-heal IndexedDB from in-memory record if it was recovered from mirror
    saveVaultAtomic(meta, record).catch(() => {});
  }

  private startTimers(): void {
    this.stopTimers();

    // Auto-lock countdown tick every second (updates DOM directly without re-rendering the page)
    this.autoLockInterval = window.setInterval(() => {
      if (!this.state.isUnlocked || !this.state.vault) return;

      const elapsedSec = Math.floor((Date.now() - this.lastActivityTimestamp) / 1000);
      const totalTimeoutSec = this.state.vault.settings.autoLockMinutes * 60;
      const remainingSec = Math.max(0, totalTimeoutSec - elapsedSec);

      this.state.autoLockCountdownSec = remainingSec;

      const timerEl = document.getElementById('autolock-countdown-display');
      if (timerEl) {
        const m = Math.floor(remainingSec / 60);
        const s = (remainingSec % 60).toString().padStart(2, '0');
        timerEl.textContent = `${m}:${s}`;
      }

      if (remainingSec <= 0) {
        this.lockVault(true);
      }
    }, 1000);

    // Auto price refresh every 90 seconds
    this.priceRefreshInterval = window.setInterval(() => {
      if (this.state.isUnlocked && document.visibilityState === 'visible') {
        this.refreshPrices();
      }
    }, 90_000);
  }

  private stopTimers(): void {
    if (this.autoLockInterval !== null) {
      clearInterval(this.autoLockInterval);
      this.autoLockInterval = null;
    }
    if (this.priceRefreshInterval !== null) {
      clearInterval(this.priceRefreshInterval);
      this.priceRefreshInterval = null;
    }
  }

  public lockVault(broadcast = true): void {
    this.stopTimers();
    this.cryptoKey = null;

    if (broadcast && this.broadcastChannel) {
      this.broadcastChannel.postMessage({ type: 'LOCK' });
    }

    this.state = {
      ...this.state,
      isUnlocked: false,
      vault: null,
      saveError: null,
    };
    this.notify();
  }

  public togglePrivacyMask(): void {
    this.state.isMasked = !this.state.isMasked;
    this.notify();
  }

  public async saveCurrentVault(): Promise<void> {
    const runSave = async () => {
      if (!this.state.vault || !this.state.metadata || !this.cryptoKey) return;

      this.state.isSaving = true;
      this.state.saveError = null;
      this.notify();

      try {
        const currentVault = this.state.vault;
        const currentMeta = this.state.metadata;
        const nextRevision = currentVault.revision + 1;

        currentVault.revision = nextRevision;
        currentVault.lastSavedAt = new Date().toISOString();

        const aad = {
          formatVersion: currentMeta.formatVersion,
          vaultId: currentMeta.vaultId,
          revision: nextRevision,
        };

        const encrypted = await encryptPayload(
          JSON.stringify(currentVault),
          this.cryptoKey,
          aad
        );

        const nextMeta: VaultMetadata = {
          ...currentMeta,
          revision: nextRevision,
          updatedAt: currentVault.lastSavedAt,
        };

        const nextRecord: EncryptedVaultRecord = {
          id: 'portfolio_payload',
          iv: encrypted.iv,
          data: encrypted.ciphertext,
          revision: nextRevision,
          updatedAt: currentVault.lastSavedAt,
        };

        await saveVaultAtomic(nextMeta, nextRecord);

        this.state.metadata = nextMeta;
        this.state.isSaving = false;
        this.notify();

        if (this.broadcastChannel) {
          this.broadcastChannel.postMessage({
            type: 'REVISION_UPDATE',
            revision: nextRevision,
          });
        }
      } catch (err) {
        this.state.isSaving = false;
        this.state.saveError = (err as Error).message;
        this.notify();
        throw err;
      }
    };

    const queued = this.saveQueue.then(runSave, runSave);
    this.saveQueue = queued.catch(() => {});
    return queued;
  }

  private async reloadVaultFromDb(): Promise<void> {
    if (!this.cryptoKey) return;
    try {
      const meta = await getVaultMetadata();
      const record = await getEncryptedRecord();
      if (!meta || !record) return;

      const aad = {
        formatVersion: meta.formatVersion,
        vaultId: meta.vaultId,
        revision: record.revision,
      };

      const plaintext = await decryptPayload(
        { ciphertext: record.data, iv: record.iv },
        this.cryptoKey,
        aad
      );

      this.state.metadata = meta;
      this.state.vault = JSON.parse(plaintext);
      this.notify();
    } catch {
      // If decryption fails, safely lock
      this.lockVault(false);
    }
  }

  public async refreshPrices(): Promise<void> {
    if (!this.state.vault) return;

    const heldAssetIds = Array.from(
      new Set(this.state.vault.transactions.map((t) => t.assetId))
    );

    const { settings } = this.state.vault;

    if (settings.privacyMode === 'offline') {
      this.state.priceStatus = 'offline';
      this.notify();
      return;
    }

    try {
      // Auto-resolve metadata for held assets using COMMON_ASSET_ALIASES if missing
      let hasNewMeta = false;
      if (!this.state.vault.customAssets) {
        this.state.vault.customAssets = {};
      }
      for (const heldId of heldAssetIds) {
        const lower = heldId.toLowerCase();
        const aliasMeta = COMMON_ASSET_ALIASES[lower] || COMMON_ASSET_ALIASES[heldId];
        if (aliasMeta) {
          const currentMeta = this.state.vault.customAssets[heldId] || this.state.vault.customAssets[lower];
          if (!currentMeta || (aliasMeta.coingeckoId && currentMeta.coingeckoId !== aliasMeta.coingeckoId)) {
            this.state.vault.customAssets[heldId] = { ...currentMeta, ...aliasMeta };
            this.state.vault.customAssets[lower] = { ...currentMeta, ...aliasMeta };
            hasNewMeta = true;
          }
        }
      }
      if (hasNewMeta) {
        await this.saveCurrentVault();
      }

      const result = await fetchAssetPrices(
        heldAssetIds,
        settings.privacyMode,
        settings.currency,
        this.state.vault.customAssets
      );

      this.state.prices = {
        ...this.state.prices,
        ...result.prices,
      };
      this.state.lastPriceUpdate = Date.now();
      this.state.priceStatus = result.isRateLimited ? 'cache' : 'live';
      this.notify();
    } catch {
      this.state.priceStatus = 'error';
      this.notify();
    }
  }

  public async setCustomAssetMeta(assetId: string, meta: CustomAssetMeta): Promise<void> {
    if (!this.state.vault) return;
    if (!this.state.vault.customAssets) {
      this.state.vault.customAssets = {};
    }
    this.state.vault.customAssets[assetId] = meta;
    this.state.vault.customAssets[assetId.toLowerCase()] = meta;
    if (meta.coingeckoId) {
      this.state.vault.customAssets[meta.coingeckoId] = meta;
    }
    await this.saveCurrentVault();
  }

  public async addTransaction(txData: Omit<Transaction, 'id'>): Promise<void> {
    if (!this.state.vault) return;

    const lower = txData.assetId.toLowerCase();
    const canonical = COMMON_ASSET_ALIASES[lower]?.id || txData.assetId;

    const newTx: Transaction = {
      ...txData,
      assetId: canonical,
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    };

    this.state.vault.transactions.push(newTx);
    await this.saveCurrentVault();
    this.refreshPrices();
  }

  public async deleteTransaction(id: string): Promise<void> {
    if (!this.state.vault) return;

    this.state.vault.transactions = this.state.vault.transactions.filter(
      (t) => t.id !== id
    );
    await this.saveCurrentVault();
  }

  public async addAccount(accountData: Omit<Account, 'id' | 'createdAt'>): Promise<void> {
    if (!this.state.vault) return;

    let { chain, address, name, type, notes, color } = accountData;

    if (address) {
      const parsed = parseAndNormalizeAddress(address, chain);
      if (parsed && parsed.address) {
        address = parsed.address;
        if (!chain && parsed.chain) {
          chain = parsed.chain;
        }
      }
    } else {
      // Only auto-extract from name or notes if it is a genuinely valid blockchain address
      const candidate = name || notes;
      if (candidate) {
        const parsed = parseAndNormalizeAddress(candidate, chain);
        if (parsed && parsed.address && parsed.chain && validateAddress(parsed.chain, parsed.address)) {
          address = parsed.address;
          if (!chain) {
            chain = parsed.chain;
          }
        }
      }
    }

    const newAccount: Account = {
      name,
      type,
      chain,
      address,
      notes,
      color,
      id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };

    this.state.vault.accounts.push(newAccount);
    await this.saveCurrentVault();
  }

  public async updateAccount(accountId: string, data: Partial<Account>): Promise<void> {
    if (!this.state.vault) return;

    const acc = this.state.vault.accounts.find((a) => a.id === accountId);
    if (!acc) return;

    if (data.address) {
      const parsed = parseAndNormalizeAddress(data.address, data.chain || acc.chain);
      if (parsed && parsed.address) {
        data.address = parsed.address;
        if (!data.chain && parsed.chain) {
          data.chain = parsed.chain;
        }
      }
    } else if (!acc.address && (data.name || data.notes)) {
      const candidate = data.name || data.notes;
      if (candidate) {
        const parsed = parseAndNormalizeAddress(candidate, data.chain || acc.chain);
        if (parsed && parsed.address && parsed.chain && validateAddress(parsed.chain, parsed.address)) {
          data.address = parsed.address;
          if (!data.chain) {
            data.chain = parsed.chain;
          }
        }
      }
    }

    Object.assign(acc, data);
    await this.saveCurrentVault();
  }

  public async deleteAccount(accountId: string): Promise<void> {
    if (!this.state.vault) return;

    const hasTxs = this.state.vault.transactions.some(
      (t) => t.accountId === accountId || t.toAccountId === accountId
    );
    if (hasTxs) {
      throw new Error('Cannot delete account with existing transactions. Delete associated transactions first.');
    }

    this.state.vault.accounts = this.state.vault.accounts.filter((a) => a.id !== accountId);
    await this.saveCurrentVault();
  }

  public async syncAccount(
    accountId: string
  ): Promise<{ syncedAssets: number; updated: boolean }> {
    if (!this.state.vault) {
      throw new Error('Vault is locked.');
    }

    const account = this.state.vault.accounts.find((a) => a.id === accountId);
    if (!account) {
      throw new Error('Account not found.');
    }

    // Auto-heal / extract address if a valid address/URL was placed in name or notes
    if (!account.chain || !account.address) {
      const candidate = account.address || account.name || account.notes;
      if (candidate) {
        const parsed = parseAndNormalizeAddress(candidate, account.chain);
        if (parsed && parsed.address && parsed.chain && validateAddress(parsed.chain, parsed.address)) {
          account.address = parsed.address;
          account.chain = parsed.chain;
          if (account.name === candidate && (candidate.includes('http') || parsed.sourceType !== 'raw_address' || candidate.startsWith('0x') || candidate.startsWith('bc1') || candidate.startsWith('1') || candidate.startsWith('3'))) {
            account.name = `${CHAINS_CONFIG[parsed.chain]?.name || 'On-Chain'} Wallet`;
          }
          await this.saveCurrentVault();
        }
      }
    }

    if (!account.chain || !account.address) {
      throw new Error('Account does not have a linked blockchain address. Click Edit to add an address.');
    }

    const chainConfig = CHAINS_CONFIG[account.chain];
    const shortAddr = shortenAddress(account.address);

    const extraContracts: string[] = [];
    if (account.notes) {
      const matches = account.notes.match(/0x[a-fA-F0-9]{40}/g) || [];
      for (const m of matches) {
        if (m.toLowerCase() !== account.address.toLowerCase()) {
          extraContracts.push(m);
        }
      }
    }

    const { balances: onChainBalances, tokenScanComplete } = await fetchOnChainAccountBalances(
      account.chain,
      account.address,
      extraContracts
    );
    let changeCount = 0;

    for (const item of onChainBalances) {
      // Register custom asset metadata if discovered
      if (item.name && item.symbol && (!this.state.vault.customAssets || !this.state.vault.customAssets[item.assetId])) {
        if (!this.state.vault.customAssets) this.state.vault.customAssets = {};
        this.state.vault.customAssets[item.assetId] = {
          id: item.assetId,
          symbol: item.symbol,
          name: item.name,
          network: item.network,
          coingeckoId: item.coingeckoId,
          iconUrl: item.iconUrl,
        };
      }

      const currentBalDecimal = getAccountAssetBalance(this.state.vault, account.id, item.assetId);
      const targetBalDecimal = new Decimal(item.quantity);
      const diff = targetBalDecimal.minus(currentBalDecimal);

      // Skip negligible float/dust differences below 10^-10
      if (diff.abs().lessThan('0.0000000001')) {
        continue;
      }

      const nowIso = new Date().toISOString();
      const unitPrice =
        this.state.vault.manualPrices[item.assetId] ||
        this.state.prices[item.assetId]?.price ||
        '0';
      const quoteCurrency = this.state.vault.settings.currency;

      if (diff.isPositive()) {
        const newTx: Transaction = {
          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: 'initial_balance',
          accountId: account.id,
          assetId: item.assetId,
          network: item.network || chainConfig?.name,
          quantity: diff.toString(),
          unitPrice,
          quoteCurrency,
          feeAmount: '0',
          feeAssetId: quoteCurrency,
          occurredAt: nowIso,
          notes: `On-chain auto-sync from ${chainConfig?.name || account.chain} (${shortAddr})`,
        };
        this.state.vault.transactions.push(newTx);
        changeCount++;
      } else if (diff.isNegative()) {
        const newTx: Transaction = {
          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: 'sell',
          accountId: account.id,
          assetId: item.assetId,
          network: item.network || chainConfig?.name,
          quantity: diff.abs().toString(),
          unitPrice,
          quoteCurrency,
          feeAmount: '0',
          feeAssetId: quoteCurrency,
          occurredAt: nowIso,
          notes: `On-chain auto-sync adjustment from ${chainConfig?.name || account.chain} (${shortAddr})`,
        };
        this.state.vault.transactions.push(newTx);
        changeCount++;
      }
    }

    // Reconcile tokens that were previously synced on this account/chain but now have 0 balance on-chain
    if (tokenScanComplete) {
      const returnedAssetIds = new Set(onChainBalances.map((b) => b.assetId.toLowerCase()));
      const expectedNetwork = account.chain === 'base' ? 'Base' : account.chain === 'cardano' ? 'Cardano' : chainConfig?.name;
      const candidateAssetIds = new Set<string>();

      for (const tx of this.state.vault.transactions) {
        if (tx.accountId !== account.id && tx.toAccountId !== account.id) continue;
        const isChainMatch =
          (expectedNetwork && tx.network === expectedNetwork) ||
          Boolean(tx.notes?.startsWith('On-chain auto-sync'));
        if (isChainMatch && !returnedAssetIds.has(tx.assetId.toLowerCase())) {
          candidateAssetIds.add(tx.assetId);
        }
      }

      for (const missingAssetId of candidateAssetIds) {
        const currentBal = getAccountAssetBalance(this.state.vault, account.id, missingAssetId);
        if (currentBal.greaterThan('0.0000000001')) {
          const quoteCurrency = this.state.vault.settings.currency;
          const unitPrice =
            this.state.vault.manualPrices[missingAssetId] ||
            this.state.prices[missingAssetId]?.price ||
            '0';
          this.state.vault.transactions.push({
            id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            type: 'sell',
            accountId: account.id,
            assetId: missingAssetId,
            network: expectedNetwork || chainConfig?.name,
            quantity: currentBal.toString(),
            unitPrice,
            quoteCurrency,
            feeAmount: '0',
            feeAssetId: quoteCurrency,
            occurredAt: new Date().toISOString(),
            notes: `On-chain auto-sync adjustment from ${chainConfig?.name || account.chain} (${shortAddr})`,
          });
          changeCount++;
        }
      }
    }

    account.lastSyncedAt = new Date().toISOString();
    await this.saveCurrentVault();
    this.refreshPrices();

    return {
      syncedAssets: onChainBalances.length,
      updated: changeCount > 0,
    };
  }

  public async syncAllAccounts(): Promise<{ totalSynced: number; errors: string[] }> {
    if (!this.state.vault) {
      throw new Error('Vault is locked.');
    }

    // Auto-heal accounts where address was entered as a URL, or valid address placed in name/notes
    let healedCount = 0;
    for (const acc of this.state.vault.accounts) {
      const candidate = acc.address || acc.name || acc.notes;
      if (candidate) {
        const parsed = parseAndNormalizeAddress(candidate, acc.chain);
        if (parsed && parsed.address && parsed.chain && validateAddress(parsed.chain, parsed.address)) {
          if (acc.address !== parsed.address || acc.chain !== parsed.chain) {
            acc.address = parsed.address;
            acc.chain = parsed.chain;
            if (acc.name === candidate && (candidate.includes('http') || parsed.sourceType !== 'raw_address' || candidate.startsWith('0x') || candidate.startsWith('bc1') || candidate.startsWith('1') || candidate.startsWith('3'))) {
              acc.name = `${CHAINS_CONFIG[parsed.chain]?.name || 'On-Chain'} Wallet`;
            }
            healedCount++;
          }
        }
      }
    }
    if (healedCount > 0) {
      await this.saveCurrentVault();
    }

    const onChainAccounts = this.state.vault.accounts.filter(
      (a) => a.chain && a.address && a.address.trim().length > 0
    );

    if (onChainAccounts.length === 0) {
      return { totalSynced: 0, errors: [] };
    }

    let totalSynced = 0;
    const errors: string[] = [];

    for (const acc of onChainAccounts) {
      try {
        await this.syncAccount(acc.id);
        totalSynced++;
      } catch (err) {
        errors.push(`${acc.name}: ${(err as Error).message}`);
      }
    }

    return { totalSynced, errors };
  }


  public async updateSettings(settingsData: Partial<UserSettings>): Promise<void> {
    if (!this.state.vault) return;

    const prevCurrency = this.state.vault.settings.currency;

    this.state.vault.settings = {
      ...this.state.vault.settings,
      ...settingsData,
    };

    if (settingsData.currency && settingsData.currency !== prevCurrency) {
      this.state.prices = {};
      this.state.lastPriceUpdate = null;
    }

    if (typeof settingsData.autoLockMinutes === 'number') {
      this.lastActivityTimestamp = Date.now();
      this.state.autoLockCountdownSec = this.state.vault.settings.autoLockMinutes * 60;
    }

    if (settingsData.theme) {
      applyTheme(settingsData.theme);
    }

    await this.saveCurrentVault();
    this.refreshPrices();
  }

  public async loadDemoData(): Promise<void> {
    if (!this.state.vault) return;

    const demoAccounts = getDemoAccounts();
    const demoTransactions = getDemoTransactions();

    // Merge accounts without duplicating IDs
    const existingAccIds = new Set(this.state.vault.accounts.map((a) => a.id));
    for (const acc of demoAccounts) {
      if (!existingAccIds.has(acc.id)) {
        this.state.vault.accounts.push(acc);
        existingAccIds.add(acc.id);
      }
    }

    // Set demo transactions
    this.state.vault.transactions = [...demoTransactions];

    await this.saveCurrentVault();
    await this.refreshPrices();
  }

  public async clearTransactions(): Promise<void> {
    if (!this.state.vault) return;

    this.state.vault.transactions = [];
    this.state.vault.manualPrices = {};

    await this.saveCurrentVault();
    await this.refreshPrices();
  }

  public async setManualPrice(assetId: string, price: string): Promise<void> {
    if (!this.state.vault) return;

    if (!price || parseFloat(price) <= 0) {
      delete this.state.vault.manualPrices[assetId];
    } else {
      this.state.vault.manualPrices[assetId] = price;
    }
    await this.saveCurrentVault();
  }

  public async applyLicense(licenseKey: string): Promise<void> {
    const result = await verifyLicenseKey(licenseKey);
    if (!result.valid || !this.state.metadata) {
      throw new Error(result.error || 'Invalid license key.');
    }

    this.state.metadata.licenseKey = licenseKey;
    this.state.isPro = true;

    // Save metadata
    const record = await getEncryptedRecord();
    if (record) {
      await saveVaultAtomic(this.state.metadata, record);
    }
    this.notify();
  }

  public async changePassword(newPassword: string): Promise<void> {
    if (!this.state.vault || !this.state.metadata) {
      throw new Error('Vault is not unlocked.');
    }

    const prevKey = this.cryptoKey;
    const prevSalt = this.state.metadata.salt;
    const prevIterations = this.state.metadata.iterations;

    const newSalt = generateSalt();
    const newKey = await deriveKeyFromPassword(
      newPassword,
      newSalt,
      DEFAULT_PBKDF2_ITERATIONS
    );

    this.cryptoKey = newKey;
    this.state.metadata.salt = bufferToBase64(newSalt);
    this.state.metadata.iterations = DEFAULT_PBKDF2_ITERATIONS;

    try {
      await this.saveCurrentVault();
    } catch (err) {
      this.cryptoKey = prevKey;
      this.state.metadata.salt = prevSalt;
      this.state.metadata.iterations = prevIterations;
      throw err;
    }
  }
}

export const store = new StateStore();
