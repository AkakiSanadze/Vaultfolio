import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Always permit CORS for frontend clients
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const rawAddress = (req.query.address || (req.body && req.body.address)) as string;
  if (!rawAddress) {
    return res.status(400).json({ error: 'Address is required' });
  }

  const address = rawAddress.trim();

  try {
    const isStakeAddr = address.startsWith('stake1');
    const endpoint = isStakeAddr
      ? 'https://api.koios.rest/api/v1/account_info'
      : 'https://api.koios.rest/api/v1/address_info';

    const payload = isStakeAddr
      ? { _stake_addresses: [address] }
      : { _addresses: [address] };

    const koiosRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!koiosRes.ok) {
      return res.status(koiosRes.status).json({ error: `Koios API returned ${koiosRes.status}` });
    }

    const list = await koiosRes.json();
    if (!Array.isArray(list) || list.length === 0) {
      return res.status(200).json({ balance: '0', lovelace: '0' });
    }

    const lovelace = isStakeAddr
      ? (list[0].total_balance || list[0].controlled_total_stake || '0')
      : (list[0].balance || '0');

    return res.status(200).json({ balance: lovelace, lovelace });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
