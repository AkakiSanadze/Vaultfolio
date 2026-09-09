import type { VercelRequest, VercelResponse } from '@vercel/node';

function decodeAssetName(hex: string): string {
  if (!hex) return '';
  try {
    const bytes: number[] = [];
    for (let i = 0; i < hex.length; i += 2) {
      bytes.push(parseInt(hex.substr(i, 2), 16));
    }
    const decoded = Buffer.from(bytes).toString('utf8');
    const printable = decoded.replace(/[\x00-\x1F\x7F-\x9F]/g, '').trim();
    return printable || hex;
  } catch {
    return hex;
  }
}

export interface ParsedCardanoAsset {
  policyId: string;
  assetNameHex: string;
  assetName: string;
  fingerprint?: string;
  decimals: number;
  quantity: string;
}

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

    if (isStakeAddr) {
      // Query account_info and account_assets concurrently
      const [acctRes, assetsRes] = await Promise.all([
        fetch('https://api.koios.rest/api/v1/account_info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ _stake_addresses: [address] }),
        }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch('https://api.koios.rest/api/v1/account_assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ _stake_addresses: [address] }),
        }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      ]);

      const acct = Array.isArray(acctRes) && acctRes.length > 0 ? acctRes[0] : null;
      const lovelace = acct ? (acct.total_balance || acct.controlled_total_stake || '0') : '0';

      const assets: ParsedCardanoAsset[] = [];
      if (Array.isArray(assetsRes)) {
        for (const item of assetsRes) {
          const qty = String(item.quantity || '0');
          if (qty === '0') continue;

          const decimals = typeof item.decimals === 'number' ? item.decimals : 0;
          // Filter out NFTs (quantity 1 and 0 decimals)
          if (qty === '1' && decimals === 0) continue;

          assets.push({
            policyId: item.policy_id,
            assetNameHex: item.asset_name,
            assetName: decodeAssetName(item.asset_name),
            fingerprint: item.fingerprint,
            decimals,
            quantity: qty,
          });
        }
      }

      return res.status(200).json({
        balance: lovelace,
        lovelace,
        stakeAddress: address,
        rewardsAvailable: acct?.rewards_available || '0',
        assets,
      });
    }

    // Otherwise, query address_info first
    const addrRes = await fetch('https://api.koios.rest/api/v1/address_info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ _addresses: [address] }),
    });

    if (!addrRes.ok) {
      return res.status(addrRes.status).json({ error: `Koios API returned ${addrRes.status}` });
    }

    const addrList = await addrRes.json();
    if (!Array.isArray(addrList) || addrList.length === 0) {
      return res.status(200).json({ balance: '0', lovelace: '0', assets: [] });
    }

    const addrInfo = addrList[0];
    const stakeAddress = addrInfo.stake_address;

    let lovelace = addrInfo.balance || '0';
    let rewardsAvailable = '0';
    const assets: ParsedCardanoAsset[] = [];

    if (stakeAddress) {
      // Wallet has associated stake address: fetch comprehensive account_info & account_assets
      const [acctRes, assetsRes] = await Promise.all([
        fetch('https://api.koios.rest/api/v1/account_info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ _stake_addresses: [stakeAddress] }),
        }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch('https://api.koios.rest/api/v1/account_assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ _stake_addresses: [stakeAddress] }),
        }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      ]);

      const acct = Array.isArray(acctRes) && acctRes.length > 0 ? acctRes[0] : null;
      if (acct && acct.total_balance) {
        lovelace = acct.total_balance;
        rewardsAvailable = acct.rewards_available || '0';
      }

      if (Array.isArray(assetsRes) && assetsRes.length > 0) {
        for (const item of assetsRes) {
          const qty = String(item.quantity || '0');
          if (qty === '0') continue;

          const decimals = typeof item.decimals === 'number' ? item.decimals : 0;
          // Filter out NFTs (quantity 1 and 0 decimals)
          if (qty === '1' && decimals === 0) continue;

          assets.push({
            policyId: item.policy_id,
            assetNameHex: item.asset_name,
            assetName: decodeAssetName(item.asset_name),
            fingerprint: item.fingerprint,
            decimals,
            quantity: qty,
          });
        }
      }
    }

    // Fallback for assets if account_assets was empty or no stake key was present
    if (assets.length === 0 && Array.isArray(addrInfo.utxo_set)) {
      const aggMap = new Map<string, { policyId: string; assetNameHex: string; decimals: number; quantity: bigint }>();
      for (const utxo of addrInfo.utxo_set) {
        if (!Array.isArray(utxo.asset_list)) continue;
        for (const item of utxo.asset_list) {
          const key = `${item.policy_id}:${item.asset_name}`;
          const current = aggMap.get(key);
          const itemQty = BigInt(item.quantity || '0');
          if (current) {
            current.quantity += itemQty;
          } else {
            aggMap.set(key, {
              policyId: item.policy_id,
              assetNameHex: item.asset_name,
              decimals: typeof item.decimals === 'number' ? item.decimals : 0,
              quantity: itemQty,
            });
          }
        }
      }

      for (const item of aggMap.values()) {
        const qtyStr = item.quantity.toString();
        if (qtyStr === '0') continue;
        if (qtyStr === '1' && item.decimals === 0) continue; // Skip NFTs

        assets.push({
          policyId: item.policyId,
          assetNameHex: item.assetNameHex,
          assetName: decodeAssetName(item.assetNameHex),
          decimals: item.decimals,
          quantity: qtyStr,
        });
      }
    }

    return res.status(200).json({
      balance: lovelace,
      lovelace,
      stakeAddress: stakeAddress || null,
      rewardsAvailable,
      assets,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
