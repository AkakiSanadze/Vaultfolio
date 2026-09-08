import { PriceRecord, PrivacyMode, STANDARD_PRIVACY_ASSETS } from './models';

const CACHE_TTL_MS = 120_000; // 120 seconds
const COINGECKO_BASE_URL = 'https://api.coingecko.com/api/v3';

interface CachedEntry {
  price: string;
  change24h: string;
  timestamp: number;
}

const memoryCache = new Map<string, CachedEntry>();
let inFlightRequest: Promise<Record<string, PriceRecord>> | null = null;
let rateLimitUntil = 0;

export async function fetchAssetPrices(
  heldAssetIds: string[],
  privacyMode: PrivacyMode,
  currency: 'USD' | 'EUR' | 'GBP' = 'USD'
): Promise<{ prices: Record<string, PriceRecord>; isRateLimited: boolean; error?: string }> {
  const result: Record<string, PriceRecord> = {};
  const now = Date.now();

  // Populate from existing cache first
  heldAssetIds.forEach((id) => {
    const cached = memoryCache.get(id);
    if (cached) {
      const isStale = now - cached.timestamp > CACHE_TTL_MS;
      result[id] = {
        price: cached.price,
        change24h: cached.change24h,
        lastUpdated: cached.timestamp,
        source: isStale ? 'cache' : 'live',
      };
    }
  });

  // If in Offline mode, never make network requests
  if (privacyMode === 'offline') {
    return { prices: result, isRateLimited: false };
  }

  // If rate-limited, wait until expiry or return cached
  if (now < rateLimitUntil) {
    return { prices: result, isRateLimited: true, error: 'Rate limit active. Using cached prices.' };
  }

  // Determine list of coin IDs to fetch
  const idsToFetch = new Set<string>();

  if (privacyMode === 'standard') {
    // Standard privacy mode: batch with top public assets to obfuscate held assets
    STANDARD_PRIVACY_ASSETS.forEach((a) => idsToFetch.add(a.coingeckoId));
    heldAssetIds.forEach((id) => idsToFetch.add(id));
  } else {
    // Targeted privacy mode: only held assets
    heldAssetIds.forEach((id) => idsToFetch.add(id));
  }

  // Filter out IDs that were refreshed recently (< 60s)
  const expiredIds = Array.from(idsToFetch).filter((id) => {
    const cached = memoryCache.get(id);
    return !cached || now - cached.timestamp >= CACHE_TTL_MS / 2;
  });

  if (expiredIds.length === 0) {
    return { prices: result, isRateLimited: false };
  }

  // Deduplicate concurrent requests
  if (inFlightRequest) {
    try {
      const concurrentPrices = await inFlightRequest;
      return { prices: { ...result, ...concurrentPrices }, isRateLimited: false };
    } catch {
      return { prices: result, isRateLimited: false };
    }
  }

  const vsCurrency = currency.toLowerCase();
  const idsQuery = expiredIds.join(',');
  const url = `${COINGECKO_BASE_URL}/simple/price?ids=${encodeURIComponent(
    idsQuery
  )}&vs_currencies=${vsCurrency}&include_24hr_change=true`;

  const fetchPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'omit', // Crucial privacy practice: no cookies
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.status === 429) {
        const retryAfterHeader = response.headers.get('Retry-After');
        const retrySec = retryAfterHeader ? parseInt(retryAfterHeader, 10) || 60 : 60;
        rateLimitUntil = Date.now() + retrySec * 1000;
        return result;
      }

      if (!response.ok) {
        throw new Error(`Price API responded with status ${response.status}`);
      }

      const data = await response.json();
      const updatedNow = Date.now();

      for (const [coinId, coinData] of Object.entries(data)) {
        if (typeof coinData === 'object' && coinData !== null) {
          const rawPrice = (coinData as Record<string, number>)[vsCurrency];
          const rawChange = (coinData as Record<string, number>)[`${vsCurrency}_24h_change`];

          if (typeof rawPrice === 'number') {
            const priceStr = rawPrice.toString();
            const changeStr = typeof rawChange === 'number' ? rawChange.toFixed(2) : '0';

            memoryCache.set(coinId, {
              price: priceStr,
              change24h: changeStr,
              timestamp: updatedNow,
            });

            if (heldAssetIds.includes(coinId)) {
              result[coinId] = {
                price: priceStr,
                change24h: changeStr,
                lastUpdated: updatedNow,
                source: 'live',
              };
            }
          }
        }
      }

      return result;
    } catch (err) {
      clearTimeout(timeoutId);
      // Retain existing cache values
      return result;
    } finally {
      inFlightRequest = null;
    }
  })();

  inFlightRequest = fetchPromise;

  try {
    const fetched = await fetchPromise;
    return { prices: fetched, isRateLimited: now < rateLimitUntil };
  } catch (err) {
    return { prices: result, isRateLimited: false, error: (err as Error).message };
  }
}
