import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';

const PRIVATE_KEY_PEM = `REDACTED_PRIVATE_KEY`;

const ADMIN_SECRET = process.env.ADMIN_SECRET || 'vaultfolio2026';

function generateRandomLicenseId(): string {
  const bytes = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `VF-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}-${bytes.slice(12, 16)}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Secret');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const providedSecret =
    req.headers['x-admin-secret'] ||
    req.query.secret ||
    (req.body && req.body.secret);

  if (providedSecret !== ADMIN_SECRET) {
    return res.status(401).json({ error: 'Unauthorized: Invalid Admin Secret.' });
  }

  try {
    const plan = (req.body?.plan || req.query?.plan || 'lifetime_pro') as string;
    const licenseId = generateRandomLicenseId();
    const issuedAt = new Date().toISOString().split('T')[0];

    const payload = {
      version: 1,
      product: 'vaultfolio' as const,
      licenseId,
      plan: plan as 'lifetime_pro',
      issuedAt,
      keyId: 'vf-key-1',
    };

    // Canonical serialization (alphabetical keys)
    const ordered: Record<string, unknown> = {};
    (Object.keys(payload).sort() as Array<keyof typeof payload>).forEach((k) => {
      ordered[k] = payload[k];
    });
    const canonicalBytes = Buffer.from(JSON.stringify(ordered), 'utf-8');

    // Sign with ECDSA SHA-256 IEEE-P1363
    const signer = crypto.createSign('SHA256');
    signer.update(canonicalBytes);
    signer.end();

    const signature = signer
      .sign({
        key: PRIVATE_KEY_PEM,
        dsaEncoding: 'ieee-p1363',
      })
      .toString('base64');

    const signedObj = { payload, signature };
    const base64Token = Buffer.from(JSON.stringify(signedObj)).toString('base64');

    return res.status(200).json({
      success: true,
      licenseId,
      issuedAt,
      plan,
      base64Token,
      signedObj,
    });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
}
