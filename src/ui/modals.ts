import { store } from '../state/store';
import { STANDARD_PRIVACY_ASSETS, TransactionType, AccountType } from '../core/models';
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
  const customAssetInput = document.getElementById('tx-custom-asset') as HTMLInputElement;

  // Initialize asset dropdown
  if (assetSelect) {
    const assetOptions = STANDARD_PRIVACY_ASSETS.map(
      (a) => `<option value="${a.coingeckoId}">${a.name} (${a.symbol})</option>`
    ).join('');
    assetSelect.innerHTML = assetOptions + `<option value="custom">+ Custom CoinGecko ID...</option>`;
  }

  typeSelect?.addEventListener('change', () => {
    if (toAccountGroup) {
      toAccountGroup.style.display = typeSelect.value === 'transfer' ? 'flex' : 'none';
    }
  });

  assetSelect?.addEventListener('change', () => {
    if (customAssetInput) {
      customAssetInput.style.display = assetSelect.value === 'custom' ? 'block' : 'none';
      if (assetSelect.value === 'custom') customAssetInput.focus();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const state = store.getState();
    if (!state.vault) return;

    const type = typeSelect.value as TransactionType;
    let assetId = assetSelect.value;
    if (assetId === 'custom') {
      assetId = customAssetInput.value.trim().toLowerCase();
    }
    if (!assetId) {
      alert('Please choose or enter a valid asset ID.');
      return;
    }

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
          <div style="font-weight: 600; color: #ffffff; font-size: 0.9rem;">${acc.name}</div>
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

    await store.updateSettings({
      currency,
      privacyMode,
      autoLockMinutes,
    });

    dialog.close();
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
  if (assetSelect) {
    const assetOptions = STANDARD_PRIVACY_ASSETS.map(
      (a) => `<option value="${a.coingeckoId}" ${defaultAssetId === a.coingeckoId ? 'selected' : ''}>${a.name} (${a.symbol})</option>`
    ).join('');
    assetSelect.innerHTML = assetOptions + `<option value="custom">+ Custom CoinGecko ID...</option>`;
    if (defaultAssetId && !STANDARD_PRIVACY_ASSETS.some((a) => a.coingeckoId === defaultAssetId)) {
      assetSelect.value = 'custom';
      const customInput = document.getElementById('tx-custom-asset') as HTMLInputElement;
      if (customInput) {
        customInput.style.display = 'block';
        customInput.value = defaultAssetId;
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
