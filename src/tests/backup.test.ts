import { describe, it, expect } from 'vitest';
import { createBackupPayload, validateAndPreviewBackup } from '../core/backup';
import { VaultMetadata, EncryptedVaultRecord } from '../core/models';
import {
  generateSalt,
  generateIV,
  generateVaultId,
  deriveKeyFromPassword,
  encryptPayload,
  bufferToBase64,
} from '../core/crypto';

describe('Vault Backup & Restore Engine', () => {
  it('correctly creates and previews backup with trial decryption and structural inspection', async () => {
    const password = 'StrongPassword!2026';
    const salt = generateSalt();
    const vaultId = generateVaultId();
    const key = await deriveKeyFromPassword(password, salt, 100_000);

    const vaultData = {
      revision: 3,
      settings: {
        currency: 'USD',
        privacyMode: 'standard',
        autoLockMinutes: 15,
        theme: 'dark',
        hideZeroBalances: false,
      },
      accounts: [
        { id: 'a1', name: 'Cold', type: 'cold_storage', createdAt: '2026-01-01' },
      ],
      transactions: [
        {
          id: 't1',
          type: 'buy',
          accountId: 'a1',
          assetId: 'solana',
          quantity: '10',
          unitPrice: '150',
          quoteCurrency: 'USD',
          feeAmount: '0',
          feeAssetId: 'USD',
          occurredAt: '2026-01-01T00:00:00Z',
        },
      ],
      manualPrices: {},
      lastSavedAt: '2026-01-01T00:00:00Z',
    };

    const aad = { formatVersion: 1, vaultId, revision: 3 };
    const iv = generateIV();
    const encrypted = await encryptPayload(JSON.stringify(vaultData), key, aad, iv);

    const meta: VaultMetadata = {
      id: 'config',
      formatVersion: 1,
      vaultId,
      salt: bufferToBase64(salt),
      iterations: 100_000,
      revision: 3,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const record: EncryptedVaultRecord = {
      id: 'portfolio_payload',
      iv: encrypted.iv,
      data: encrypted.ciphertext,
      revision: 3,
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const backupPayload = createBackupPayload(meta, record);
    const backupJson = JSON.stringify(backupPayload);

    // Test successful trial decryption and preview
    const preview = await validateAndPreviewBackup(backupJson, password);
    expect(preview.valid).toBe(true);
    expect(preview.vaultId).toBe(vaultId);
    expect(preview.revision).toBe(3);
    expect(preview.accountsCount).toBe(1);
    expect(preview.transactionsCount).toBe(1);
    expect(preview.uniqueAssetsCount).toBe(1);

    // Test rejection on bad password
    await expect(validateAndPreviewBackup(backupJson, 'WrongPassword')).rejects.toThrow(
      'Incorrect password or corrupted vault.'
    );
  });
});
