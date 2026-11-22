import { LicensePayload, SignedLicense } from './models';
import { base64ToUint8Array, stringToUtf8, utf8ToString } from './crypto';

// Embedded SPKI Public Key for Vaultfolio Lifetime Pro licenses
export const VAULTFOLIO_PUBLIC_KEY_SPKI_B64 =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEWj5WVGzq0ykvyy74NVLd1iq/VX99pwq4M6rKbSQgHQLVph5WK9nEg2aucUYZKh7iI9v5jen9lXcWHS1HuHRNGg==';

let cachedCryptoPublicKey: CryptoKey | null = null;

async function getPublicKey(publicKeySpkiB64?: string): Promise<CryptoKey> {
  if (!publicKeySpkiB64 && cachedCryptoPublicKey) return cachedCryptoPublicKey;

  const keyBytes = base64ToUint8Array(publicKeySpkiB64 || VAULTFOLIO_PUBLIC_KEY_SPKI_B64);
  const imported = await crypto.subtle.importKey(
    'spki',
    keyBytes as unknown as BufferSource,
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    true,
    ['verify']
  );

  if (!publicKeySpkiB64) {
    cachedCryptoPublicKey = imported;
  }
  return imported;
}

export function canonicalSerialize(payload: LicensePayload): Uint8Array {
  // Canonical serialization: strict alphabetical ordering of keys
  const ordered: Record<string, unknown> = {};
  const keys = Object.keys(payload).sort() as Array<keyof LicensePayload>;
  keys.forEach((k) => {
    ordered[k] = payload[k];
  });
  return stringToUtf8(JSON.stringify(ordered));
}

export async function verifyLicenseKey(
  rawLicenseString: string,
  publicKeySpkiB64?: string
): Promise<{ valid: boolean; payload?: LicensePayload; error?: string }> {
  try {
    const trimmed = rawLicenseString.trim();
    if (!trimmed) {
      return { valid: false, error: 'License string is empty.' };
    }

    // License can be encoded as Base64 JSON or raw JSON
    let decodedJson = trimmed;
    if (!trimmed.startsWith('{')) {
      try {
        decodedJson = utf8ToString(base64ToUint8Array(trimmed));
      } catch {
        return { valid: false, error: 'Invalid license format (not Base64 or JSON).' };
      }
    }

    const signedLicense = JSON.parse(decodedJson) as SignedLicense;

    if (!signedLicense.payload || !signedLicense.signature) {
      return { valid: false, error: 'Missing license payload or digital signature.' };
    }

    const { payload, signature } = signedLicense;

    if (payload.product !== 'vaultfolio' || payload.version !== 1) {
      return { valid: false, error: 'License is not valid for Vaultfolio v1.' };
    }

    const canonicalBytes = canonicalSerialize(payload);
    const signatureBytes = base64ToUint8Array(signature);
    const publicKey = await getPublicKey(publicKeySpkiB64);

    const isValid = await crypto.subtle.verify(
      {
        name: 'ECDSA',
        hash: { name: 'SHA-256' },
      },
      publicKey,
      signatureBytes as unknown as BufferSource,
      canonicalBytes as unknown as BufferSource
    );

    if (!isValid) {
      return { valid: false, error: 'Digital signature verification failed.' };
    }

    return { valid: true, payload };
  } catch (err) {
    return { valid: false, error: (err as Error).message };
  }
}
