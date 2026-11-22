import { store } from '../state/store';
import {
  STANDARD_PRIVACY_ASSETS,
  TransactionType,
  AccountType,
  CustomAssetMeta,
  COMMON_ASSET_ALIASES,
  SupportedChain,
} from '../core/models';
import { searchCoins, fetchSingleCoinPrice } from '../core/api';
import { createBackupPayload, downloadBackupFile, validateAndPreviewBackup, restoreBackup } from '../core/backup';
import { getVaultMetadata, getEncryptedRecord, clearVaultDatabase } from '../core/db';
import {
  CHAINS_CONFIG,
  getExplorerUrl,
  shortenAddress,
  validateAddress,
  parseAndNormalizeAddress,
} from '../core/onchain';
import { escapeHtml, sanitizeUrl } from './escape';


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
  // Lock or unlock document.body scroll whenever any modal opens or closes
  const updateModalOpenClass = () => {
    const anyOpen = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog.modal-dialog')).some(
      (d) => d.open
    );
    if (anyOpen) {
      document.body.classList.add('modal-open');
    } else {
      document.body.classList.remove('modal-open');
    }
  };

  const dialogObserver = new MutationObserver(() => {
    updateModalOpenClass();
  });

  document.querySelectorAll<HTMLDialogElement>('dialog.modal-dialog').forEach((dialog) => {
    dialogObserver.observe(dialog, { attributes: true, attributeFilter: ['open'] });

    dialog.addEventListener('close', () => {
      updateModalOpenClass();
    });

    // If clicking directly on the dialog element (the backdrop), close it
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) {
        dialog.close();
      }
    });

    // Prevent touch dragging on the backdrop from pulling the underlying page
    dialog.addEventListener(
      'touchmove',
      (e) => {
        if (e.target === dialog) {
          e.preventDefault();
        }
      },
      { passive: false }
    );

    // Prevent touch dragging on non-scrollable header or footer from bouncing background
    dialog.querySelectorAll('.modal-header, .modal-footer').forEach((el) => {
      el.addEventListener(
        'touchmove',
        (e) => {
          e.preventDefault();
        },
        { passive: false }
      );
    });
  });

  // Handle [data-close-dialog] buttons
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
    } else if (state.vault?.settings.privacyMode !== 'offline') {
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
      if (store.getState().vault?.settings.privacyMode === 'offline') {
        if (customResultsDiv) {
          customResultsDiv.innerHTML = `
            <div style="padding: 10px 12px; font-size: 0.78rem; color: var(--text-secondary); text-align: center;">
              Offline mode active. Saving with custom ID "<code>${escapeHtml(query)}</code>".
            </div>
          `;
          customResultsDiv.style.display = 'block';
        }
        return;
      }

      const results = await searchCoins(query);
      if (!customResultsDiv) return;

      if (results.length === 0) {
        customResultsDiv.innerHTML = `
          <div style="padding: 10px 12px; font-size: 0.78rem; color: var(--text-secondary); text-align: center;">
            No direct matches found. You can still save with ID "<code>${escapeHtml(query)}</code>".
          </div>
        `;
        customResultsDiv.style.display = 'block';
        return;
      }

      customResultsDiv.innerHTML = results
        .map(
          (c) => {
            const safeThumb = sanitizeUrl(c.thumb);
            return `
          <div class="asset-search-item" data-id="${escapeHtml(c.id)}" data-symbol="${escapeHtml(c.symbol)}" data-name="${escapeHtml(c.name)}" data-thumb="${escapeHtml(safeThumb)}">
            ${safeThumb ? `<img src="${safeThumb}" class="asset-search-thumb" alt="${escapeHtml(c.symbol)}" />` : ''}
            <div class="asset-search-info">
              <span class="asset-search-name">${escapeHtml(c.name)} (${escapeHtml(c.symbol)})</span>
              <span class="asset-search-meta">CoinGecko ID: ${escapeHtml(c.id)}</span>
            </div>
            ${c.marketCapRank ? `<span class="asset-search-badge">#${c.marketCapRank}</span>` : ''}
          </div>
        `;
          }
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
      const safeThumb = sanitizeUrl(thumb);
      customSelectedDiv.innerHTML = `
        <div class="custom-asset-pill">
          ${safeThumb ? `<img src="${safeThumb}" alt="${escapeHtml(symbol)}" />` : ''}
          <div style="display: flex; flex-direction: column;">
            <strong style="color: var(--text-primary);">${escapeHtml(name)} (${escapeHtml(symbol)})</strong>
            <span style="font-size: 0.7rem; color: var(--text-muted); font-family: monospace;">CoinGecko ID: ${escapeHtml(id)}</span>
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
    if (state.vault?.settings.privacyMode !== 'offline') {
      const live = await fetchSingleCoinPrice(id, state.vault?.settings.currency || 'USD');
      if (live && priceInput && (!priceInput.value || priceInput.value === '0')) {
        priceInput.value = live.price;
      }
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
        } else if (state.vault.settings.privacyMode !== 'offline') {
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
        } else {
          assetId = lower;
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
    if (type === 'transfer' && toAccountId === accountId) {
      alert('Source and destination accounts must be different for a transfer.');
      return;
    }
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

export function openEditAccountModal(accountId: string): void {
  const dialog = document.getElementById('dialog-accounts') as HTMLDialogElement;
  if (!dialog) return;

  populateAccountsList();
  dialog.showModal();

  const state = store.getState();
  const acc = state.vault?.accounts.find((a) => a.id === accountId);
  if (!acc) return;

  const form = document.getElementById('form-add-account') as HTMLFormElement;
  const editIdInput = document.getElementById('acc-edit-id') as HTMLInputElement;
  const titleEl = document.getElementById('form-account-title');
  const nameInput = document.getElementById('acc-name') as HTMLInputElement;
  const typeSelect = document.getElementById('acc-type') as HTMLSelectElement;
  const chainSelect = document.getElementById('acc-chain') as HTMLSelectElement;
  const addressInput = document.getElementById('acc-address') as HTMLInputElement;
  const notesInput = document.getElementById('acc-notes') as HTMLInputElement;
  const submitBtn = document.getElementById('btn-submit-account') as HTMLButtonElement;
  const cancelBtn = document.getElementById('btn-cancel-edit-account') as HTMLButtonElement;

  if (editIdInput) editIdInput.value = acc.id;
  if (titleEl) titleEl.textContent = `✏️ Edit Account: ${acc.name}`;
  if (nameInput) nameInput.value = acc.name;
  if (typeSelect) typeSelect.value = acc.type;
  if (chainSelect) chainSelect.value = acc.chain || '';
  if (addressInput) addressInput.value = acc.address || '';
  if (notesInput) notesInput.value = acc.notes || '';
  if (submitBtn) submitBtn.textContent = 'Save Changes & Sync';
  if (cancelBtn) cancelBtn.style.display = 'inline-flex';

  form?.scrollIntoView({ behavior: 'smooth' });
  if (addressInput) {
    addressInput.focus();
    addressInput.dispatchEvent(new Event('input'));
  }
}

function setupAccountsModal(): void {
  const dialog = document.getElementById('dialog-accounts') as HTMLDialogElement;
  const form = document.getElementById('form-add-account') as HTMLFormElement;
  const syncAllBtn = document.getElementById('btn-sync-all-accounts');
  const chainSelect = document.getElementById('acc-chain') as HTMLSelectElement | null;
  const addressInput = document.getElementById('acc-address') as HTMLInputElement | null;
  const nameInput = document.getElementById('acc-name') as HTMLInputElement | null;
  const cancelBtn = document.getElementById('btn-cancel-edit-account') as HTMLButtonElement | null;
  if (!dialog || !form) return;

  const resetFormState = () => {
    form.reset();
    const editIdInput = document.getElementById('acc-edit-id') as HTMLInputElement;
    const titleEl = document.getElementById('form-account-title');
    const submitBtn = document.getElementById('btn-submit-account') as HTMLButtonElement;
    const feedback = document.getElementById('acc-address-feedback');

    if (editIdInput) editIdInput.value = '';
    if (titleEl) titleEl.textContent = '+ Add or Link Account';
    if (submitBtn) submitBtn.textContent = 'Add Account';
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (feedback) feedback.style.display = 'none';
  };

  cancelBtn?.addEventListener('click', () => {
    resetFormState();
  });

  chainSelect?.addEventListener('change', () => {
    const val = chainSelect.value as SupportedChain;
    if (val && CHAINS_CONFIG[val] && addressInput) {
      addressInput.placeholder = CHAINS_CONFIG[val].addressPlaceholder;
    } else if (addressInput) {
      addressInput.placeholder = 'Paste address (bc1q..., 0x...) or mempool.space link';
    }
  });

  // Live URL and address auto-detection
  addressInput?.addEventListener('input', () => {
    const val = addressInput.value.trim();
    const feedback = document.getElementById('acc-address-feedback');
    if (!val) {
      if (feedback) feedback.style.display = 'none';
      return;
    }

    const selectedChain = (chainSelect?.value as SupportedChain) || undefined;
    const parsed = parseAndNormalizeAddress(val, selectedChain);
    if (parsed) {
      if (parsed.sourceType === 'explorer_url' || parsed.sourceType === 'uri_scheme') {
        addressInput.value = parsed.address;
      }
      if (parsed.chain && chainSelect && (!chainSelect.value || parsed.sourceType !== 'raw_address')) {
        chainSelect.value = parsed.chain;
      }
      const effectiveChain = parsed.chain || selectedChain;
      const isValid = effectiveChain ? validateAddress(effectiveChain, parsed.address) : false;
      if (feedback) {
        if (isValid && effectiveChain) {
          const chainName = CHAINS_CONFIG[effectiveChain]?.name || 'Blockchain';
          feedback.innerHTML = `✓ Detected <strong>${escapeHtml(chainName)}</strong> address (${escapeHtml(shortenAddress(parsed.address))})`;
          feedback.style.color = 'var(--color-green-light)';
        } else {
          feedback.innerHTML = `⚠️ Address format not recognized. Please check network.`;
          feedback.style.color = 'var(--color-gold)';
        }
        feedback.style.display = 'block';
      }
    } else if (feedback) {
      feedback.innerHTML = `⚠️ Address format not recognized. Please check network.`;
      feedback.style.color = 'var(--color-gold)';
      feedback.style.display = 'block';
    }
  });

  // Auto-extract only if user accidentally pasted a valid URL/address into Name field
  nameInput?.addEventListener('input', () => {
    const val = nameInput.value.trim();
    if (val.length < 15) return;
    const parsed = parseAndNormalizeAddress(val);
    if (
      parsed &&
      parsed.chain &&
      validateAddress(parsed.chain, parsed.address) &&
      addressInput &&
      !addressInput.value
    ) {
      addressInput.value = parsed.address;
      if (chainSelect) {
        chainSelect.value = parsed.chain;
      }
      nameInput.value = `${CHAINS_CONFIG[parsed.chain]?.name || 'Crypto'} Wallet`;
      const feedback = document.getElementById('acc-address-feedback');
      if (feedback) {
        feedback.innerHTML = `✓ Address extracted: <strong>${escapeHtml(CHAINS_CONFIG[parsed.chain]?.name)}</strong> (${escapeHtml(shortenAddress(parsed.address))})`;
        feedback.style.color = 'var(--color-green-light)';
        feedback.style.display = 'block';
      }
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = (document.getElementById('acc-edit-id') as HTMLInputElement)?.value.trim();
    const name = nameInput ? nameInput.value.trim() : '';
    const typeSelect = document.getElementById('acc-type') as HTMLSelectElement;
    const notesInput = document.getElementById('acc-notes') as HTMLInputElement;

    if (!name) return;

    let chain = (chainSelect?.value as SupportedChain) || undefined;
    let address = addressInput?.value.trim() || undefined;

    if (address) {
      const parsed = parseAndNormalizeAddress(address, chain);
      if (parsed && parsed.address) {
        address = parsed.address;
        if (!chain && parsed.chain) {
          chain = parsed.chain;
        }
      }
    }

    if (chain && !address) {
      alert('Please provide a public wallet address for the selected blockchain.');
      addressInput?.focus();
      return;
    }

    if (address && !chain) {
      alert('Please select the blockchain network corresponding to this address.');
      chainSelect?.focus();
      return;
    }

    if (chain && address && !validateAddress(chain, address)) {
      alert(`Invalid address format for ${CHAINS_CONFIG[chain]?.name || chain}. Please check the address.`);
      addressInput?.focus();
      return;
    }

    const submitBtn = document.getElementById('btn-submit-account') as HTMLButtonElement;
    if (submitBtn) {
      submitBtn.setAttribute('disabled', 'true');
      submitBtn.textContent = editId ? 'Saving changes...' : 'Adding Account...';
    }

    let savedSuccessfully = false;
    try {
      if (editId) {
        await store.updateAccount(editId, {
          name,
          type: typeSelect.value as AccountType,
          chain,
          address,
          notes: notesInput.value.trim() || undefined,
        });

        if (chain && address) {
          try {
            if (submitBtn) submitBtn.textContent = 'Syncing on-chain...';
            await store.syncAccount(editId);
          } catch (syncErr) {
            console.warn('Sync error on edit:', syncErr);
          }
        }
      } else {
        await store.addAccount({
          name,
          type: typeSelect.value as AccountType,
          chain,
          address,
          notes: notesInput.value.trim() || undefined,
        });

        // If on-chain linked, trigger immediate sync
        if (chain && address) {
          const addedAcc = store.getState().vault?.accounts.slice(-1)[0];
          if (addedAcc) {
            try {
              if (submitBtn) submitBtn.textContent = 'Syncing on-chain...';
              await store.syncAccount(addedAcc.id);
            } catch (syncErr) {
              console.warn('Initial sync error:', syncErr);
            }
          }
        }
      }

      savedSuccessfully = true;
      resetFormState();
      populateAccountsList();
    } catch (err) {
      alert(`Failed to save account: ${(err as Error).message}`);
    } finally {
      if (submitBtn) {
        submitBtn.removeAttribute('disabled');
        if (!savedSuccessfully) {
          submitBtn.textContent = editId ? 'Save Changes & Sync' : 'Add Account';
        }
      }
    }
  });

  syncAllBtn?.addEventListener('click', async () => {
    syncAllBtn.setAttribute('disabled', 'true');
    const originalText = syncAllBtn.innerHTML;
    syncAllBtn.innerHTML = '<span class="is-spinning">🔄</span> Syncing Nodes...';

    try {
      const res = await store.syncAllAccounts();
      if (res.errors.length > 0) {
        alert(`Synced ${res.totalSynced} accounts with some warnings:\n${res.errors.join('\n')}`);
      } else if (res.totalSynced === 0) {
        alert('No accounts have a linked blockchain address. Add or edit an account to link an address.');
      } else {
        alert(`✓ Successfully synced ${res.totalSynced} on-chain account(s)!`);
      }
      populateAccountsList();
    } catch (err) {
      alert(`Sync failed: ${(err as Error).message}`);
    } finally {
      syncAllBtn.removeAttribute('disabled');
      syncAllBtn.innerHTML = originalText;
    }
  });

  // Wire up container actions (Sync single account, Edit account & Delete account)
  const listContainer = document.getElementById('accounts-list-container');
  listContainer?.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;

    // Single account sync
    const syncBtn = target.closest<HTMLButtonElement>('.btn-sync-single-account');
    if (syncBtn) {
      const accId = syncBtn.dataset.accountId;
      if (!accId) return;

      const originalHtml = syncBtn.innerHTML;
      syncBtn.setAttribute('disabled', 'true');
      syncBtn.innerHTML = '<span class="is-spinning">🔄</span>';

      try {
        await store.syncAccount(accId);
        populateAccountsList();
      } catch (err) {
        alert(`Sync error: ${(err as Error).message}`);
        syncBtn.removeAttribute('disabled');
        syncBtn.innerHTML = originalHtml;
      }
      return;
    }

    // Edit account
    const editBtn = target.closest<HTMLButtonElement>('.btn-edit-account');
    if (editBtn) {
      const accId = editBtn.dataset.accountId;
      if (!accId) return;
      openEditAccountModal(accId);
      return;
    }

    // Delete account
    const deleteBtn = target.closest<HTMLButtonElement>('.btn-delete-account');
    if (deleteBtn) {
      const accId = deleteBtn.dataset.accountId;
      if (!accId) return;

      if (!confirm('Are you sure you want to delete this account?')) {
        return;
      }

      try {
        await store.deleteAccount(accId);
        populateAccountsList();
      } catch (err) {
        alert((err as Error).message);
      }
    }
  });
}

export function populateAccountsList(): void {
  const container = document.getElementById('accounts-list-container');
  if (!container) return;

  const state = store.getState();
  if (!state.vault) return;

  if (state.vault.accounts.length === 0) {
    container.innerHTML = `
      <div style="padding: 16px; text-align: center; color: var(--text-secondary); font-size: 0.85rem;">
        No accounts found. Use the form below to add one.
      </div>
    `;
    return;
  }

  const html = state.vault.accounts
    .map((acc) => {
      const hasOnChain = acc.chain && acc.address;
      const chainCfg = hasOnChain ? CHAINS_CONFIG[acc.chain!] : null;
      const explorerUrl = hasOnChain ? getExplorerUrl(acc.chain!, acc.address!) : null;
      const shortAddr = hasOnChain ? shortenAddress(acc.address!) : null;
      const lastSyncedStr = acc.lastSyncedAt
        ? `Synced ${new Date(acc.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : null;

      return `
        <div class="account-item-card" style="display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; background: var(--bg-surface-2); border-radius: var(--radius-md); border: 1px solid var(--border-subtle);">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px;">
            <div style="min-width: 0;">
              <div style="font-weight: 600; color: var(--text-primary); font-size: 0.9rem; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span>${escapeHtml(acc.name)}</span>
                ${
                  chainCfg
                    ? `<span class="badge-network badge-network-${chainCfg.id}">${chainCfg.name}</span>`
                    : ''
                }
              </div>
              <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; margin-top: 2px;">
                ${escapeHtml(acc.type.replace('_', ' '))}${acc.notes ? ` • ${escapeHtml(acc.notes)}` : ''}
              </div>
            </div>

            <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
              ${
                hasOnChain
                  ? `
                    <button type="button" class="btn btn-secondary btn-sm btn-sync-single-account" data-account-id="${escapeHtml(acc.id)}" title="Sync on-chain balance now" style="padding: 4px 8px; font-size: 0.72rem;">
                      🔄 Sync
                    </button>
                    <a href="${explorerUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" title="View address on explorer" style="padding: 4px 8px; font-size: 0.72rem; text-decoration: none;">
                      🔗 Explorer
                    </a>
                  `
                  : ''
              }
              <button type="button" class="btn btn-secondary btn-sm btn-edit-account" data-account-id="${escapeHtml(acc.id)}" title="Edit account" style="padding: 4px 8px; font-size: 0.72rem;">
                ✏️ Edit
              </button>
              <button type="button" class="btn btn-danger btn-sm btn-delete-account" data-account-id="${escapeHtml(acc.id)}" title="Delete account" style="padding: 4px 8px; font-size: 0.72rem;">
                ✕
              </button>
            </div>
          </div>

          ${
            hasOnChain
              ? `
                <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.72rem; color: var(--text-secondary); border-top: 1px solid var(--border-subtle); padding-top: 6px;">
                  <span style="font-family: monospace; color: var(--accent);">${escapeHtml(shortAddr)}</span>
                  <span>${lastSyncedStr || 'Not synced yet'}</span>
                </div>
              `
              : ''
          }
        </div>
      `;
    })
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

    const pasteInput = document.getElementById('backup-paste-input') as HTMLTextAreaElement | null;
    const file = fileInput.files?.[0];
    const pastedText = pasteInput?.value?.trim();

    if (!file && !pastedText) {
      if (errorContainer) {
        errorContainer.textContent = 'Please select a .vault file or paste its content.';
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
      const text = file ? await file.text() : pastedText!;
      const preview = await validateAndPreviewBackup(text, password);
      verifiedBackupPayload = preview.backup;

      if (previewContainer) {
        previewContainer.innerHTML = `
          <div style="background: var(--bg-surface-2); padding: 14px; border-radius: var(--radius-md); font-size: 0.82rem; border: 1px solid var(--border-medium);">
            <div style="color: var(--color-green-light); font-weight: 600; margin-bottom: 6px;">✓ Decryption & Verification Succeeded</div>
            <div><strong>Vault ID:</strong> ${escapeHtml(preview.vaultId.slice(0, 12))}...</div>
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
    const hideZeroBalances = (document.getElementById('setting-hide-zero') as HTMLInputElement)?.checked ?? false;

    await store.updateSettings({
      currency,
      privacyMode,
      autoLockMinutes,
      hideZeroBalances,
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
  const form = document.getElementById('form-add-tx') as HTMLFormElement | null;
  const state = store.getState();
  if (!dialog || !state.vault) return;

  form?.reset();

  const typeSelect = document.getElementById('tx-type') as HTMLSelectElement | null;
  const toAccountGroup = document.getElementById('group-to-account') as HTMLElement | null;
  if (typeSelect) typeSelect.value = 'buy';
  if (toAccountGroup) toAccountGroup.style.display = 'none';

  // Populate accounts dropdown
  const accSelect = document.getElementById('tx-account') as HTMLSelectElement;
  const toAccSelect = document.getElementById('tx-to-account') as HTMLSelectElement;
  if (accSelect && toAccSelect) {
    const accOptions = state.vault.accounts
      .map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} (${escapeHtml(a.type.replace('_', ' '))})</option>`)
      .join('');
    accSelect.innerHTML = accOptions;
    toAccSelect.innerHTML = accOptions;
  }

  // Populate assets dropdown
  const assetSelect = document.getElementById('tx-asset') as HTMLSelectElement;
  const customContainer = document.getElementById('custom-asset-container') as HTMLElement;
  const customInput = document.getElementById('tx-custom-asset') as HTMLInputElement;
  const customSelectedDiv = document.getElementById('custom-asset-selected') as HTMLElement | null;
  const customResultsDiv = document.getElementById('custom-asset-results') as HTMLElement | null;
  const priceInput = document.getElementById('tx-price') as HTMLInputElement;

  if (customSelectedDiv) customSelectedDiv.style.display = 'none';
  if (customResultsDiv) customResultsDiv.style.display = 'none';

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
