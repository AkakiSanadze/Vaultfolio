import { describe, it, expect } from 'vitest';
import {
  generateSalt,
  generateIV,
  generateVaultId,
  deriveKeyFromPassword,
  encryptPayload,
  decryptPayload,
} from '../core/crypto';

describe('Web Crypto Core', () => {
  it('generates cryptographically distinct salts and IVs', () => {
    const salt1 = generateSalt();
    const salt2 = generateSalt();
    expect(salt1.byteLength).toBe(16);
    expect(salt2.byteLength).toBe(16);
    expect(salt1).not.toEqual(salt2);

    const iv1 = generateIV();
    const iv2 = generateIV();
    expect(iv1.byteLength).toBe(12);
    expect(iv2.byteLength).toBe(12);
    expect(iv1).not.toEqual(iv2);
  });

  it('encrypts and decrypts payload correctly with matching password and AAD', async () => {
    const password = 'SuperSecretMasterPassword!2026';
    const salt = generateSalt();
    const vaultId = generateVaultId();
    const aad = { formatVersion: 1, vaultId, revision: 1 };

    // Use lower iterations in unit test for execution speed
    const key = await deriveKeyFromPassword(password, salt, 100_000);

    const originalData = JSON.stringify({
      secretMessage: 'Hello zero-knowledge world!',
      balances: [1, 2, 3],
    });

    const encrypted = await encryptPayload(originalData, key, aad);
    expect(encrypted.ciphertext).toBeTruthy();
    expect(encrypted.iv).toBeTruthy();

    const decrypted = await decryptPayload(encrypted, key, aad);
    expect(decrypted).toBe(originalData);
  });

  it('fails decryption when password is wrong', async () => {
    const salt = generateSalt();
    const vaultId = generateVaultId();
    const aad = { formatVersion: 1, vaultId, revision: 1 };

    const correctKey = await deriveKeyFromPassword('CorrectPassword', salt, 100_000);
    const wrongKey = await deriveKeyFromPassword('WrongPassword', salt, 100_000);

    const encrypted = await encryptPayload('confidential portfolio', correctKey, aad);

    await expect(decryptPayload(encrypted, wrongKey, aad)).rejects.toThrow(
      'Incorrect password or corrupted vault.'
    );
  });

  it('fails decryption if AAD metadata (vaultId or revision) has been tampered with', async () => {
    const salt = generateSalt();
    const vaultId = generateVaultId();
    const key = await deriveKeyFromPassword('Password123', salt, 100_000);

    const encrypted = await encryptPayload(
      'safe data',
      key,
      { formatVersion: 1, vaultId, revision: 1 }
    );

    // Tampered revision in AAD
    await expect(
      decryptPayload(encrypted, key, { formatVersion: 1, vaultId, revision: 2 })
    ).rejects.toThrow('Incorrect password or corrupted vault.');
  });
});
