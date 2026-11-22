import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function getPrivateKeyPem(overridePem?: string): string {
  if (overridePem) return overridePem.replace(/\\n/g, '\n').trim();
  loadEnvLocal();
  const envPem = process.env.LICENSE_PRIVATE_KEY_PEM;
  if (!envPem) {
    throw new Error('LICENSE_PRIVATE_KEY_PEM is not set in environment or .env.local');
  }
  return envPem.replace(/\\n/g, '\n').trim();
}

function generateRandomLicenseId(): string {
  const bytes = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `VF-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}-${bytes.slice(12, 16)}`;
}

export function createSignedLicense(
  plan: 'lifetime_pro' = 'lifetime_pro',
  privateKeyPemOverride?: string
) {
  const privateKeyPem = getPrivateKeyPem(privateKeyPemOverride);

  const payload = {
    version: 1,
    product: 'vaultfolio' as const,
    licenseId: generateRandomLicenseId(),
    plan,
    issuedAt: new Date().toISOString().split('T')[0],
    keyId: 'vf-key-2',
  };

  // Canonical serialization (alphabetical keys)
  const ordered: Record<string, unknown> = {};
  (Object.keys(payload).sort() as Array<keyof typeof payload>).forEach((k) => {
    ordered[k] = payload[k];
  });
  const canonicalBytes = Buffer.from(JSON.stringify(ordered), 'utf-8');

  // Sign using ECDSA SHA-256. WebCrypto expects IEEE-P1363 (r || s, 64 bytes)
  const signer = crypto.createSign('SHA256');
  signer.update(canonicalBytes);
  signer.end();

  const signature = signer
    .sign({
      key: privateKeyPem,
      dsaEncoding: 'ieee-p1363',
    })
    .toString('base64');

  const signedObj = {
    payload,
    signature,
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
