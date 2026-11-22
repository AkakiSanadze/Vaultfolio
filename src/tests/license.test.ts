import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { verifyLicenseKey } from '../core/license';
import { createSignedLicense } from '../../scripts/generate-license';

describe('Offline ECDSA Licensing', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const testPublicKeySpkiB64 = publicKey
    .export({ type: 'spki', format: 'der' })
    .toString('base64');
  const testPrivateKeyPem = privateKey.export({
    type: 'pkcs8',
    format: 'pem',
  }) as string;

  it('successfully verifies a valid ECDSA P-256 license token', async () => {
    const { base64Token } = createSignedLicense('lifetime_pro', testPrivateKeyPem);
    const result = await verifyLicenseKey(base64Token, testPublicKeySpkiB64);

    expect(result.valid).toBe(true);
    expect(result.payload).toBeDefined();
    expect(result.payload?.plan).toBe('lifetime_pro');
    expect(result.payload?.product).toBe('vaultfolio');
  });

  it('rejects tampered license payload', async () => {
    const { signedObj } = createSignedLicense('lifetime_pro', testPrivateKeyPem);

    // Tamper with licenseId in payload without updating digital signature
    const tampered = {
      ...signedObj,
      payload: {
        ...signedObj.payload,
        licenseId: 'VF-TAMPERED-KEY',
      },
    };

    const tamperedToken = Buffer.from(JSON.stringify(tampered)).toString('base64');
    const result = await verifyLicenseKey(tamperedToken, testPublicKeySpkiB64);

    expect(result.valid).toBe(false);
    expect(result.error).toContain('Digital signature verification failed');
  });

  it('rejects corrupt or empty strings', async () => {
    const result = await verifyLicenseKey('not-a-valid-license-at-all', testPublicKeySpkiB64);
    expect(result.valid).toBe(false);
  });
});
