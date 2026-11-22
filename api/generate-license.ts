import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';

function getPrivateKeyPem(): string | null {
  const raw = process.env.LICENSE_PRIVATE_KEY_PEM;
  if (!raw) return null;
  return raw.replace(/\\n/g, '\n').trim();
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateRandomLicenseId(): string {
  const bytes = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `VF-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}-${bytes.slice(12, 16)}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Secret');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.' });
  }

  const adminSecret = process.env.ADMIN_SECRET;
  const privateKeyPem = getPrivateKeyPem();

  if (!adminSecret || !privateKeyPem) {
    return res.status(503).json({
      error: 'License service is not configured. Set ADMIN_SECRET and LICENSE_PRIVATE_KEY_PEM.',
    });
  }

  const headerSecret = req.headers['x-admin-secret'];
  const providedSecret = Array.isArray(headerSecret) ? headerSecret[0] : headerSecret;

  if (!providedSecret || !timingSafeEquals(providedSecret, adminSecret)) {
    return res.status(401).json({ error: 'Unauthorized: Invalid Admin Secret.' });
  }

  try {
    const plan = (req.body?.plan || 'lifetime_pro') as string;
    const licenseId = generateRandomLicenseId();
    const issuedAt = new Date().toISOString().split('T')[0];

    const payload = {
      version: 1,
      product: 'vaultfolio' as const,
      licenseId,
      plan: plan as 'lifetime_pro',
      issuedAt,
      keyId: 'vf-key-2',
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
        key: privateKeyPem,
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
