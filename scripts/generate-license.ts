import crypto from 'crypto';

// Private key corresponding to the embedded public key in src/core/license.ts
const PRIVATE_KEY_PEM = `REDACTED_PRIVATE_KEY`;

function generateRandomLicenseId(): string {
  const bytes = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `VF-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}-${bytes.slice(12, 16)}`;
}

export function createSignedLicense(plan: 'lifetime_pro' = 'lifetime_pro') {
  const payload = {
    version: 1,
    product: 'vaultfolio' as const,
    licenseId: generateRandomLicenseId(),
    plan,
    issuedAt: new Date().toISOString().split('T')[0],
    keyId: 'vf-key-1'
  };

  // Canonical serialization (alphabetical keys)
  const ordered: Record<string, unknown> = {};
  (Object.keys(payload).sort() as Array<keyof typeof payload>).forEach((k) => {
    ordered[k] = payload[k];
  });
  const canonicalBytes = Buffer.from(JSON.stringify(ordered), 'utf-8');

  // Sign using ECDSA SHA-256 (DER or IEEE-P1363). WebCrypto expects IEEE-P1363 (r || s, 64 bytes)
  const signer = crypto.createSign('SHA256');
  signer.update(canonicalBytes);
  signer.end();

  // 'ieee-p1363' format matches WebCrypto ECDSA signature format
  const signature = signer.sign({
    key: PRIVATE_KEY_PEM,
    dsaEncoding: 'ieee-p1363'
  }).toString('base64');

  const signedObj = {
    payload,
    signature
  };

  const jsonString = JSON.stringify(signedObj, null, 2);
  const base64Token = Buffer.from(JSON.stringify(signedObj)).toString('base64');

  return { signedObj, jsonString, base64Token };
}

if (import.meta.url.endsWith(process.argv[1]) || process.argv[1]?.includes('generate-license')) {
  console.log('Generating Vaultfolio Pro License...\n');
  const { jsonString, base64Token } = createSignedLicense('lifetime_pro');
  console.log('================ JSON FORMAT ================');
  console.log(jsonString);
  console.log('\n============== BASE64 TOKEN ===============');
  console.log(base64Token);
  console.log('=============================================\n');
}
