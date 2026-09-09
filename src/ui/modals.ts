import { store } from '../state/store';
import {
  STANDARD_PRIVACY_ASSETS,
  TransactionType,
  AccountType,
  CustomAssetMeta,
  COMMON_ASSET_ALIASES,
} from '../core/models';
import { searchCoins, fetchSingleCoinPrice } from '../core/api';
import { createBackupPayload, downloadBackupFile, validateAndPreviewBackup, restoreBackup } from '../core/backup';
import { getVaultMetadata, getEncryptedRecord, clearVaultDatabase } from '../core/db';

export function setupModals(): void {
  setupUniversalDialogHandlers();
  setupAddTransactionModal();
  setupAccountsModal();
  setupBackupModal();
  setupSettingsModal();
  setupLicenseModal();
  setupManualPriceModal();
}

/**
 * Universal handlers for all modal dialogs:
 * 1. Closes dialog on any [data-close-dialog] click (replacing inline onclick blocked by CSP).
 * 2. Closes dialog on backdrop click (clicking outside modal-content).
 * 3. Supports Escape key closing.
 */
function setupUniversalDialogHandlers(): void {
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const closeBtn = target.closest('[data-close-dialog]');
    if (closeBtn) {
      const dialog = closeBtn.closest('dialog') as HTMLDialogElement | null;
      if (dialog && typeof dialog.close === 'function') {
        dialog.close();
      }
    }
  });

  document.querySelectorAll<HTMLDialogElement>('dialog.modal-dialog').forEach((dialog) => {
    dialog.addEventListener('click', (e) => {
      // If clicking directly on the dialog element (the backdrop), close it
      if (e.target === dialog) {
        dialog.close();
      }
    });
  });
}

function setupAddTransactionModal(): void {
  const dialog = document.getElementById('dialog-add-tx') as HTMLDialogElement;
  const form = document.getElementById('form-add-tx') as HTMLFormElement;
  if (!dialog || !form) return;

  const typeSelect = document.getElementById('tx-type') as HTMLSelectElement;
  const toAccountGroup = document.getElementById('group-to-account') as HTMLElement;
  const assetSelect = document.getElementById('tx-asset') as HTMLSelectElement;
  const customContainer = document.getElementById('custom-asset-container') as HTMLElement;
  const customAssetInput = document.getElementById('tx-custom-asset') as HTMLInputElement;
  const customSelectedDiv = document.getElementById('custom-asset-selected') as HTMLElement;
  const customResultsDiv = document.getElementById('custom-asset-results') as HTMLElement;
  const priceInput = document.getElementById('tx-price') as HTMLInputElement;

  let selectedCustomAsset: CustomAssetMeta | null = null;
  let searchDebounceTimer: any = null;

  const networkSelect = document.getElementById('tx-network') as HTMLSelectElement | null;

  // Initialize asset dropdown
  if (assetSelect) {
    const assetOptions = STANDARD_PRIVACY_ASSETS.map(
      (a) => `<option value="${a.id}">${a.name} (${a.symbol})${a.network ? ` — ${a.network}` : ''}</option>`
    ).join('');
    assetSelect.innerHTML = assetOptions + `<option value="custom">+ Search & Add Any Coin (Custom Token)...</option>`;
  }

  typeSelect?.addEventListener('change', () => {
    if (toAccountGroup) {
      toAccountGroup.style.display = typeSelect.value === 'transfer' ? 'flex' : 'none';
    }
  });

  const autofillStandardPrice = async (assetId: string) => {
    const known = STANDARD_PRIVACY_ASSETS.find((a) => a.id === assetId);
    const coingeckoId = known?.coingeckoId || assetId;
    const state = store.getState();
    const cachedPrice = state.prices[coingeckoId]?.price || state.prices[assetId]?.price;
    if (cachedPrice && priceInput) {
      priceInput.value = cachedPrice;
    } else {
      const live = await fetchSingleCoinPrice(coingeckoId, state.vault?.settings.currency || 'USD');
      if (live && priceInput) {
        priceInput.value = live.price;
      }
    }
  };

  assetSelect?.addEventListener('change', () => {
    const selectedId = assetSelect.value;
    const known = STANDARD_PRIVACY_ASSETS.find((a) => a.id === selectedId);
    if (networkSelect && known?.network) {
      networkSelect.value = known.network;
    }

    if (customContainer) {
      const isCustom = selectedId === 'custom';
      customContainer.style.display = isCustom ? 'block' : 'none';
      if (isCustom) {
        customAssetInput?.focus();
      } else {
        selectedCustomAsset = null;
        if (customSelectedDiv) customSelectedDiv.style.display = 'none';
        if (customResultsDiv) customResultsDiv.style.display = 'none';
        autofillStandardPrice(selectedId);
      }
    }
  });

  // Live debounced search on custom asset input
  customAssetInput?.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    const query = customAssetInput.value.trim();
    if (!query || query.length < 1) {
      if (customResultsDiv) customResultsDiv.style.display = 'none';
      return;
    }

    searchDebounceTimer = setTimeout(async () => {
      const results = await searchCoins(query);
      if (!customResultsDiv) return;

      if (results.length === 0) {
        customResultsDiv.innerHTML = `
          <div style="padding: 10px 12px; font-size: 0.78rem; color: var(--text-secondary); text-align: center;">
            No direct matches found. You can still save with ID "<code>${query}</code>".
          </div>
        `;
        customResultsDiv.style.display = 'block';
        return;
      }

      customResultsDiv.innerHTML = results
        .map(
          (c) => `
          <div class="asset-search-item" data-id="${c.id}" data-symbol="${c.symbol}" data-name="${c.name}" data-thumb="${c.thumb}">
            ${c.thumb ? `<img src="${c.thumb}" class="asset-search-thumb" alt="${c.symbol}" />` : ''}
            <div class="asset-search-info">
              <span class="asset-search-name">${c.name} (${c.symbol})</span>
              <span class="asset-search-meta">CoinGecko ID: ${c.id}</span>
            </div>
            ${c.marketCapRank ? `<span class="asset-search-badge">#${c.marketCapRank}</span>` : ''}
          </div>
        `
        )
        .join('');
      customResultsDiv.style.display = 'block';
    }, 250);
  });

  // Select custom coin from search dropdown
  customResultsDiv?.addEventListener('click', async (e) => {
    const item = (e.target as HTMLElement).closest('.asset-search-item') as HTMLElement;
    if (!item) return;

    const id = item.dataset.id || '';
    const symbol = item.dataset.symbol || '';
    const name = item.dataset.name || '';
    const thumb = item.dataset.thumb || '';

    selectedCustomAsset = {
      id,
      symbol,
      name,
      iconUrl: thumb,
      coingeckoId: id,
    };

    customAssetInput.value = id;
    customResultsDiv.style.display = 'none';

    if (customSelectedDiv) {
      customSelectedDiv.innerHTML = `
        <div class="custom-asset-pill">
          ${thumb ? `<img src="${thumb}" alt="${symbol}" />` : ''}
          <div style="display: flex; flex-direction: column;">
            <strong style="color: var(--text-primary);">${name} (${symbol})</strong>
            <span style="font-size: 0.7rem; color: var(--text-muted); font-family: monospace;">CoinGecko ID: ${id}</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-custom" style="margin-left: auto; padding: 2px 8px; font-size: 0.72rem;">Change</button>
        </div>
      `;
      customSelectedDiv.style.display = 'block';

      customSelectedDiv.querySelector('#btn-clear-custom')?.addEventListener('click', () => {
        selectedCustomAsset = null;
        customSelectedDiv.style.display = 'none';
        customAssetInput.value = '';
        customAssetInput.focus();
      });
    }

    // Fetch and autofill current unit price
    const state = store.getState();
    const live = await fetchSingleCoinPrice(id, state.vault?.settings.currency || 'USD');
    if (live && priceInput && (!priceInput.value || priceInput.value === '0')) {
      priceInput.value = live.price;
    }
  });

  // Close search dropdown on outside click
  document.addEventListener('click', (e) => {
    if (!customContainer?.contains(e.target as Node)) {
      if (customResultsDiv) customResultsDiv.style.display = 'none';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const state = store.getState();
    if (!state.vault) return;

    const type = typeSelect.value as TransactionType;
    let assetId = assetSelect.value;

    if (assetId === 'custom') {
      if (selectedCustomAsset) {
        assetId = selectedCustomAsset.id;
        await store.setCustomAssetMeta(assetId, selectedCustomAsset);
      } else {
        const rawText = customAssetInput.value.trim();
        if (!rawText) {
          alert('Please search for or enter a valid coin name, symbol, or CoinGecko ID.');
          return;
        }

        const lower = rawText.toLowerCase();
        // 1. Check known aliases (e.g. atom -> cosmos, vvv -> venice-token)
        if (COMMON_ASSET_ALIASES[lower]) {
          const alias = COMMON_ASSET_ALIASES[lower];
          assetId = alias.id;
          await store.setCustomAssetMeta(assetId, alias);
          await store.setCustomAssetMeta(lower, alias);
        } else {
          // 2. Try online search to auto-resolve
          const searchRes = await searchCoins(rawText);
          if (searchRes.length > 0) {
            const top = searchRes[0];
            assetId = top.id;
            const meta: CustomAssetMeta = {
              id: top.id,
              symbol: top.symbol,
              name: top.name,
              iconUrl: top.thumb,
              coingeckoId: top.id,
            };
            await store.setCustomAssetMeta(assetId, meta);
            await store.setCustomAssetMeta(lower, meta);
          } else {
            assetId = lower;
          }
        }
      }
    }

    if (!assetId) {
      alert('Please choose or enter a valid asset ID.');
      return;
    }

    const network = (document.getElementById('tx-network') as HTMLSelectElement)?.value || undefined;
    const accountId = (document.getElementById('tx-account') as HTMLSelectElement).value;
    const toAccountId = type === 'transfer' ? (document.getElementById('tx-to-account') as HTMLSelectElement).value : undefined;
    const quantity = (document.getElementById('tx-quantity') as HTMLInputElement).value;
    const unitPrice = (document.getElementById('tx-price') as HTMLInputElement).value || '0';
    const feeAmount = (document.getElementById('tx-fee') as HTMLInputElement).value || '0';
    const occurredAtVal = (document.getElementById('tx-date') as HTMLInputElement).value;
    const occurredAt = occurredAtVal ? new Date(occurredAtVal).toISOString() : new Date().toISOString();
    const notes = (document.getElementById('tx-notes') as HTMLInputElement).value.trim();

    try {
      await store.addTransaction({
        type,
        assetId,
        network,
        accountId,
        toAccountId,
        quantity,
        unitPrice,
        quoteCurrency: state.vault.settings.currency,
        feeAmount,
        feeAssetId: state.vault.settings.currency,
        occurredAt,
        notes: notes || undefined,
      });

      form.reset();
      selectedCustomAsset = null;
      if (customSelectedDiv) customSelectedDiv.style.display = 'none';
      if (customResultsDiv) customResultsDiv.style.display = 'none';
      if (customContainer) customContainer.style.display = 'none';
      dialog.close();
    } catch (err) {
      alert(`Failed to save transaction: ${(err as Error).message}`);
    }
  });
}

function setupAccountsModal(): void {
  const dialog = document.getElementById('dialog-accounts') as HTMLDialogElement;
  const form = document.getElementById('form-add-account') as HTMLFormElement;
  if (!dialog || !form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameInput = document.getElementById('acc-name') as HTMLInputElement;
    const typeSelect = document.getElementById('acc-type') as HTMLSelectElement;
    const notesInput = document.getElementById('acc-notes') as HTMLInputElement;

    if (!nameInput.value.trim()) return;

    try {
      await store.addAccount({
        name: nameInput.value.trim(),
        type: typeSelect.value as AccountType,
        notes: notesInput.value.trim() || undefined,
      });

      form.reset();
      populateAccountsList();
    } catch (err) {
      alert(`Failed to add account: ${(err as Error).message}`);
    }
  });
}

export function populateAccountsList(): void {
  const container = document.getElementById('accounts-list-container');
  if (!container) return;

  const state = store.getState();
  if (!state.vault) return;

  const html = state.vault.accounts
    .map(
      (acc) => `
      <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--bg-surface-2); border-radius: var(--radius-md); border: 1px solid var(--border-subtle);">
        <div>
          <div style="font-weight: 600; color: var(--text-primary); font-size: 0.9rem;">${acc.name}</div>
          <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase;">${acc.type.replace('_', ' ')}</div>
        </div>
      </div>
    `
    )
    .join('');

  container.innerHTML = html;
}

function setupBackupModal(): void {
  const dialog = document.getElementById('dialog-backup-restore') as HTMLDialogElement;
  if (!dialog) return;
  const exportBtn = document.getElementById('btn-export-backup');
  const previewBtn = document.getElementById('btn-preview-backup');
  const restoreConfirmBtn = document.getElementById('btn-confirm-restore');
  const fileInput = document.getElementById('backup-file-input') as HTMLInputElement;
  const passwordInput = document.getElementById('backup-file-password') as HTMLInputElement;
  const previewContainer = document.getElementById('backup-preview-box') as HTMLElement;
  const errorContainer = document.getElementById('backup-error-box') as HTMLElement;

  let verifiedBackupPayload: any = null;

  exportBtn?.addEventListener('click', async () => {
    const meta = await getVaultMetadata();
    const record = await getEncryptedRecord();
    if (!meta || !record) {
      alert('No vault data available to export.');
      return;
    }
    const backup = createBackupPayload(meta, record);
    downloadBackupFile(backup);
  });

  previewBtn?.addEventListener('click', async () => {
    if (errorContainer) errorContainer.style.display = 'none';
    if (previewContainer) previewContainer.style.display = 'none';
    if (restoreConfirmBtn) restoreConfirmBtn.style.display = 'none';

    const file = fileInput.files?.[0];
    if (!file) {
      if (errorContainer) {
        errorContainer.textContent = 'Please select a .vault file.';
        errorContainer.style.display = 'block';
      }
      return;
    }

    const password = passwordInput.value;
    if (!password) {
      if (errorContainer) {
        errorContainer.textContent = 'Please enter the master password used to encrypt this file.';
        errorContainer.style.display = 'block';
      }
      return;
    }

    previewBtn.setAttribute('disabled', 'true');
    previewBtn.textContent = 'Verifying...';

    try {
      const text = await file.text();
      const preview = await validateAndPreviewBackup(text, password);
      verifiedBackupPayload = preview.backup;

      if (previewContainer) {
        previewContainer.innerHTML = `
          <div style="background: var(--bg-surface-2); padding: 14px; border-radius: var(--radius-md); font-size: 0.82rem; border: 1px solid var(--border-medium);">
            <div style="color: var(--color-green-light); font-weight: 600; margin-bottom: 6px;">✓ Decryption & Verification Succeeded</div>
            <div><strong>Vault ID:</strong> ${preview.vaultId.slice(0, 12)}...</div>
            <div><strong>Revision:</strong> ${preview.revision}</div>
            <div><strong>Export Date:</strong> ${new Date(preview.exportedAt).toLocaleDateString()}</div>
            <div><strong>Accounts:</strong> ${preview.accountsCount}</div>
            <div><strong>Transactions:</strong> ${preview.transactionsCount}</div>
            <div><strong>Tracked Assets:</strong> ${preview.uniqueAssetsCount}</div>
          </div>
        `;
        previewContainer.style.display = 'block';
      }

      if (restoreConfirmBtn) restoreConfirmBtn.style.display = 'inline-flex';
    } catch (err) {
      if (errorContainer) {
        errorContainer.textContent = (err as Error).message;
        errorContainer.style.display = 'block';
      }
    } finally {
      previewBtn.removeAttribute('disabled');
      previewBtn.textContent = 'Inspect & Verify Backup';
    }
  });

  restoreConfirmBtn?.addEventListener('click', async () => {
    if (!verifiedBackupPayload) return;
    if (!confirm('Warning: Restoring will overwrite the current local vault on this device. Do you want to proceed?')) {
      return;
    }

    try {
      await restoreBackup(verifiedBackupPayload);
      alert('Vault restored successfully! The page will now reload.');
      window.location.reload();
    } catch (err) {
      alert(`Restore failed: ${(err as Error).message}`);
    }
  });
}

function setupSettingsModal(): void {
  const dialog = document.getElementById('dialog-settings') as HTMLDialogElement;
  const form = document.getElementById('form-settings') as HTMLFormElement;
  const pwForm = document.getElementById('form-change-password') as HTMLFormElement;
  const resetDbBtn = document.getElementById('btn-reset-vault');
  if (!dialog) return;

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currency = (document.getElementById('setting-currency') as HTMLSelectElement).value as any;
    const privacyMode = (document.getElementById('setting-privacy-mode') as HTMLSelectElement).value as any;
    const autoLockMinutes = parseInt((document.getElementById('setting-autolock') as HTMLInputElement).value, 10) || 15;
    const theme = (document.getElementById('setting-theme') as HTMLSelectElement)?.value as any;

    await store.updateSettings({
      currency,
      privacyMode,
      autoLockMinutes,
      ...(theme ? { theme } : {}),
    });

    dialog.close();
  });

  const loadDemoBtn = document.getElementById('btn-load-demo-data');
  loadDemoBtn?.addEventListener('click', async () => {
    if (confirm('Load demo portfolio with sample accounts and transactions (BTC, ETH, Base, USDC, SOL)?')) {
      await store.loadDemoData();
      dialog.close();
    }
  });

  const clearTxBtn = document.getElementById('btn-clear-transactions');
  clearTxBtn?.addEventListener('click', async () => {
    if (confirm('Are you sure you want to clear all transactions? Your vault password and accounts will be kept, but transactions will be reset.')) {
      await store.clearTransactions();
      dialog.close();
    }
  });

  pwForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newPw = (document.getElementById('setting-new-password') as HTMLInputElement).value;
    const confirmPw = (document.getElementById('setting-confirm-password') as HTMLInputElement).value;
    const msgBox = document.getElementById('pw-change-msg') as HTMLElement;

    if (newPw.length < 8) {
      if (msgBox) {
        msgBox.textContent = 'Password must be at least 8 characters.';
        msgBox.style.color = 'var(--color-red-light)';
      }
      return;
    }

    if (newPw !== confirmPw) {
      if (msgBox) {
        msgBox.textContent = 'Passwords do not match.';
        msgBox.style.color = 'var(--color-red-light)';
      }
      return;
    }

    try {
      await store.changePassword(newPw);
      pwForm.reset();
      if (msgBox) {
        msgBox.textContent = 'Master password successfully changed & vault re-encrypted!';
        msgBox.style.color = 'var(--color-green-light)';
      }
    } catch (err) {
      if (msgBox) {
        msgBox.textContent = (err as Error).message;
        msgBox.style.color = 'var(--color-red-light)';
      }
    }
  });

  resetDbBtn?.addEventListener('click', async () => {
    if (confirm('CRITICAL CAUTION: This will delete all local vault data from your browser storage. Do you wish to proceed?')) {
      await clearVaultDatabase();
      window.location.reload();
    }
  });
}

function setupLicenseModal(): void {
  const dialog = document.getElementById('dialog-license') as HTMLDialogElement;
  const form = document.getElementById('form-license') as HTMLFormElement;
  const input = document.getElementById('license-token-input') as HTMLTextAreaElement;
  const statusMsg = document.getElementById('license-status-msg') as HTMLElement;
  if (!dialog || !form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = input.value.trim();
    if (!token) return;

    try {
      await store.applyLicense(token);
      if (statusMsg) {
        statusMsg.textContent = '✓ Lifetime Pro license verified & activated!';
        statusMsg.style.color = 'var(--color-green-light)';
      }
      setTimeout(() => dialog.close(), 1000);
    } catch (err) {
      if (statusMsg) {
        statusMsg.textContent = (err as Error).message || 'Invalid license key.';
        statusMsg.style.color = 'var(--color-red-light)';
      }
    }
  });
}

function setupManualPriceModal(): void {
  const dialog = document.getElementById('dialog-manual-price') as HTMLDialogElement;
  const form = document.getElementById('form-manual-price') as HTMLFormElement;
  if (!dialog || !form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const assetId = (document.getElementById('manual-price-asset-id') as HTMLInputElement).value;
    const price = (document.getElementById('manual-price-value') as HTMLInputElement).value;

    if (assetId) {
      await store.setManualPrice(assetId, price);
      dialog.close();
    }
  });
}

export function openManualPriceModal(assetId: string, currentPrice: string): void {
  const dialog = document.getElementById('dialog-manual-price') as HTMLDialogElement;
  const assetInput = document.getElementById('manual-price-asset-id') as HTMLInputElement;
  const priceInput = document.getElementById('manual-price-value') as HTMLInputElement;
  const title = document.getElementById('manual-price-title');

  if (dialog && assetInput && priceInput) {
    assetInput.value = assetId;
    priceInput.value = currentPrice;
    if (title) title.textContent = `Set Manual Price: ${assetId.toUpperCase()}`;
    dialog.showModal();
  }
}

export function openAddTxModal(defaultAssetId?: string): void {
  const dialog = document.getElementById('dialog-add-tx') as HTMLDialogElement;
  const state = store.getState();
  if (!dialog || !state.vault) return;

  // Populate accounts dropdown
  const accSelect = document.getElementById('tx-account') as HTMLSelectElement;
  const toAccSelect = document.getElementById('tx-to-account') as HTMLSelectElement;
  if (accSelect && toAccSelect) {
    const accOptions = state.vault.accounts
      .map((a) => `<option value="${a.id}">${a.name} (${a.type.replace('_', ' ')})</option>`)
      .join('');
    accSelect.innerHTML = accOptions;
    toAccSelect.innerHTML = accOptions;
  }

  // Populate assets dropdown
  const assetSelect = document.getElementById('tx-asset') as HTMLSelectElement;
  const customContainer = document.getElementById('custom-asset-container') as HTMLElement;
  const customInput = document.getElementById('tx-custom-asset') as HTMLInputElement;
  const priceInput = document.getElementById('tx-price') as HTMLInputElement;

  if (assetSelect) {
    const networkSelect = document.getElementById('tx-network') as HTMLSelectElement | null;
    const assetOptions = STANDARD_PRIVACY_ASSETS.map(
      (a) => `<option value="${a.id}" ${defaultAssetId === a.id || defaultAssetId === a.coingeckoId ? 'selected' : ''}>${a.name} (${a.symbol})${a.network ? ` — ${a.network}` : ''}</option>`
    ).join('');
    assetSelect.innerHTML = assetOptions + `<option value="custom">+ Search & Add Any Coin (Custom Token)...</option>`;

    if (customContainer) customContainer.style.display = 'none';

    if (defaultAssetId) {
      const matched = STANDARD_PRIVACY_ASSETS.find((a) => a.id === defaultAssetId || a.coingeckoId === defaultAssetId);
      if (matched) {
        assetSelect.value = matched.id;
        if (networkSelect && matched.network) {
          networkSelect.value = matched.network;
        }
        const cachedPrice = state.prices[matched.coingeckoId]?.price || state.prices[matched.id]?.price;
        if (cachedPrice && priceInput) priceInput.value = cachedPrice;
      } else {
        assetSelect.value = 'custom';
        if (customContainer) customContainer.style.display = 'block';
        if (customInput) customInput.value = defaultAssetId;
        const cachedPrice = state.prices[defaultAssetId]?.price;
        if (cachedPrice && priceInput) priceInput.value = cachedPrice;
      }
    } else {
      // Default to first asset (Bitcoin) and autofill price
      const firstCoin = STANDARD_PRIVACY_ASSETS[0]?.coingeckoId;
      if (firstCoin && priceInput && !priceInput.value) {
        const cachedPrice = state.prices[firstCoin]?.price;
        if (cachedPrice) priceInput.value = cachedPrice;
      }
    }
  }

  const dateInput = document.getElementById('tx-date') as HTMLInputElement;
  if (dateInput) {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    dateInput.value = now.toISOString().slice(0, 16);
  }

  dialog.showModal();
}
