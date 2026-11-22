import {
  VaultMetadata,
  EncryptedVaultRecord,
  VaultBackupFile,
  DecryptedVault,
} from './models';
import {
  base64ToUint8Array,
  deriveKeyFromPassword,
  decryptPayload,
  MIN_PBKDF2_ITERATIONS,
  MAX_PBKDF2_ITERATIONS,
} from './crypto';
import { saveVaultAtomic, getVaultMetadata } from './db';

export function createBackupPayload(
  meta: VaultMetadata,
  record: EncryptedVaultRecord
): VaultBackupFile {
  return {
    format: 'vaultfolio',
    formatVersion: 1,
    vaultId: meta.vaultId,
    revision: meta.revision,
    exportedAt: new Date().toISOString(),
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: meta.iterations,
      salt: meta.salt,
    },
    cipher: {
      name: 'AES-GCM',
      keyBits: 256,
      tagBits: 128,
      iv: record.iv,
    },
    ciphertext: record.data,
  };
}

export function downloadBackupFile(backup: VaultBackupFile): void {
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().split('T')[0];
  a.href = url;
  a.download = `vaultfolio-backup-${backup.vaultId.slice(0, 8)}-rev${backup.revision}-${dateStr}.vault`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Defer revoking blob URL to give browser download manager time to persist file to disk
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

export interface BackupPreview {
  valid: boolean;
  vaultId: string;
  revision: number;
  exportedAt: string;
  accountsCount: number;
  transactionsCount: number;
  uniqueAssetsCount: number;
  decryptedVault: DecryptedVault;
  backup: VaultBackupFile;
}

export async function validateAndPreviewBackup(
  rawJson: string,
  password: string
): Promise<BackupPreview> {
  let backup: VaultBackupFile;

  try {
    backup = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid backup file: not valid JSON.');
  }

  if (backup.format !== 'vaultfolio' || backup.formatVersion !== 1) {
    throw new Error('Incompatible or invalid backup format.');
  }

  if (!backup.kdf || backup.kdf.name !== 'PBKDF2' || backup.kdf.hash !== 'SHA-256') {
    throw new Error('Unsupported Key Derivation Function in backup.');
  }

  if (
    typeof backup.kdf.iterations !== 'number' ||
    backup.kdf.iterations < MIN_PBKDF2_ITERATIONS ||
    backup.kdf.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error(
      `Invalid KDF iterations: must be between ${MIN_PBKDF2_ITERATIONS} and ${MAX_PBKDF2_ITERATIONS}.`
    );
  }

  if (!backup.kdf.salt || !backup.cipher?.iv || !backup.ciphertext) {
    throw new Error('Corrupt backup file: missing cryptographic parameters.');
  }

  // In-memory trial decryption to verify password and payload integrity
  const salt = base64ToUint8Array(backup.kdf.salt);
  const key = await deriveKeyFromPassword(password, salt, backup.kdf.iterations);

  const aad = {
    formatVersion: backup.formatVersion,
    vaultId: backup.vaultId,
    revision: backup.revision,
  };

  const plaintext = await decryptPayload(
    {
      ciphertext: backup.ciphertext,
      iv: backup.cipher.iv,
    },
    key,
    aad
  );

  let decryptedVault: DecryptedVault;
  try {
    decryptedVault = JSON.parse(plaintext);
  } catch {
    throw new Error('Backup decrypted successfully but contains corrupt JSON structure.');
  }

  if (!Array.isArray(decryptedVault.accounts) || !Array.isArray(decryptedVault.transactions)) {
    throw new Error('Backup data does not contain expected portfolio structure.');
  }

  const assetSet = new Set(decryptedVault.transactions.map((t) => t.assetId));

  return {
    valid: true,
    vaultId: backup.vaultId,
    revision: backup.revision,
    exportedAt: backup.exportedAt,
    accountsCount: decryptedVault.accounts.length,
    transactionsCount: decryptedVault.transactions.length,
    uniqueAssetsCount: assetSet.size,
    decryptedVault,
    backup,
  };
}

export async function restoreBackup(backup: VaultBackupFile): Promise<void> {
  const existingMeta = await getVaultMetadata().catch(() => null);

  const meta: VaultMetadata = {
    id: 'config',
    formatVersion: backup.formatVersion,
    vaultId: backup.vaultId,
    salt: backup.kdf.salt,
    iterations: backup.kdf.iterations,
    revision: backup.revision,
    ...(existingMeta?.licenseKey ? { licenseKey: existingMeta.licenseKey } : {}),
    createdAt: backup.exportedAt,
    updatedAt: new Date().toISOString(),
  };

  const record: EncryptedVaultRecord = {
    id: 'portfolio_payload',
    iv: backup.cipher.iv,
    data: backup.ciphertext,
    revision: backup.revision,
    updatedAt: new Date().toISOString(),
  };

  await saveVaultAtomic(meta, record);
}
