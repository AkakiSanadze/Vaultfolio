/**
 * Vaultfolio Web Crypto API Core
 * 
 * Provides PBKDF2 key derivation (SHA-256, 600k iterations) and
 * AES-GCM-256 authenticated encryption with fresh 12-byte IV per write
 * and Additional Authenticated Data (AAD) binding.
 */

export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 2_000_000;
export const SALT_LENGTH_BYTES = 16;
export const IV_LENGTH_BYTES = 12;
export const AES_KEY_BITS = 256;
export const AUTH_TAG_BITS = 128;

export interface EncryptedData {
  ciphertext: string; // Base64
  iv: string;         // Base64
}

export interface AADMetadata {
  formatVersion: number;
  vaultId: string;
  revision: number;
}

// ============================
// Encoding / Binary Helpers
// ============================

export function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function stringToUtf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

export function utf8ToString(bytes: ArrayBuffer | Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

export function getRandomBytes(length: number): Uint8Array {
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  return array;
}

export function generateSalt(): Uint8Array {
  return getRandomBytes(SALT_LENGTH_BYTES);
}

export function generateIV(): Uint8Array {
  return getRandomBytes(IV_LENGTH_BYTES);
}

export function generateVaultId(): string {
  const bytes = getRandomBytes(16);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ============================
// PBKDF2 Key Derivation
// ============================

/**
 * Derives a non-extractable AES-GCM 256-bit CryptoKey from a master password.
 */
export async function deriveKeyFromPassword(
  password: string,
  salt: Uint8Array,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  if (iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) {
    throw new Error(`PBKDF2 iterations must be between ${MIN_PBKDF2_ITERATIONS} and ${MAX_PBKDF2_ITERATIONS}.`);
  }

  const passwordBytes = stringToUtf8(password);

  const passwordKey = await crypto.subtle.importKey(
    'raw',
    passwordBytes as unknown as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: iterations,
      hash: 'SHA-256',
    },
    passwordKey,
    {
      name: 'AES-GCM',
      length: AES_KEY_BITS,
    },
    false, // Non-extractable for memory safety
    ['encrypt', 'decrypt']
  );
}

// ============================
// AES-GCM Encryption / Decryption
// ============================

/**
 * Serializes AAD metadata canonically to ensure exact byte matching.
 */
export function serializeAAD(aad: AADMetadata): Uint8Array {
  const canonicalString = JSON.stringify({
    formatVersion: aad.formatVersion,
    revision: aad.revision,
    vaultId: aad.vaultId,
  });
  return stringToUtf8(canonicalString);
}

/**
 * Encrypts plaintext JSON string using AES-GCM-256 with fresh IV and bound AAD.
 */
export async function encryptPayload(
  plaintext: string,
  key: CryptoKey,
  aad: AADMetadata,
  iv: Uint8Array = generateIV()
): Promise<EncryptedData> {
  const encodedPlaintext = stringToUtf8(plaintext);
  const additionalData = serializeAAD(aad);

  const ciphertextBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as unknown as BufferSource,
      additionalData: additionalData as unknown as BufferSource,
      tagLength: AUTH_TAG_BITS,
    },
    key,
    encodedPlaintext as unknown as BufferSource
  );

  return {
    ciphertext: bufferToBase64(ciphertextBuffer),
    iv: bufferToBase64(iv),
  };
}

/**
 * Decrypts AES-GCM-256 ciphertext with bound AAD.
 * Throws a sanitized error on any verification or decryption failure.
 */
export async function decryptPayload(
  encrypted: EncryptedData,
  key: CryptoKey,
  aad: AADMetadata
): Promise<string> {
  const iv = base64ToUint8Array(encrypted.iv);
  const ciphertext = base64ToUint8Array(encrypted.ciphertext);
  const additionalData = serializeAAD(aad);

  try {
    const decryptedBuffer = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
        additionalData: additionalData as unknown as BufferSource,
        tagLength: AUTH_TAG_BITS,
      },
      key,
      ciphertext as unknown as BufferSource
    );

    return utf8ToString(decryptedBuffer);
  } catch (_err) {
    // Sanitized message: never leak cryptographic internals or auth tag nuances
    throw new Error('Incorrect password or corrupted vault.');
  }
}
