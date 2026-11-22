import { PriceRecord, PrivacyMode, STANDARD_PRIVACY_ASSETS, COMMON_ASSET_ALIASES, CustomAssetMeta } from './models';

const CACHE_TTL_MS = 120_000; // 120 seconds
const COINGECKO_BASE_URL = 'https://api.coingecko.com/api/v3';

export interface SearchCoinResult {
  id: string;
  name: string;
  symbol: string;
  thumb: string;
  large: string;
  marketCapRank: number | null;
}

interface CachedEntry {
  price: string;
  change24h: string;
  timestamp: number;
}

const memoryCache = new Map<string, CachedEntry>();
const searchCache = new Map<string, { results: SearchCoinResult[]; timestamp: number }>();
let inFlightRequest: { key: string; promise: Promise<Record<string, PriceRecord>> } | null = null;
let rateLimitUntil = 0;

function cacheKey(vsCurrency: string, coinId: string): string {
  return `${vsCurrency}:${coinId}`;
}

function resolveCanonicalCoinId(
  heldId: string,
  customAssets?: Record<string, CustomAssetMeta>
): string {
  const lower = heldId.toLowerCase();
  if (customAssets?.[heldId]?.coingeckoId) return customAssets[heldId].coingeckoId!;
  if (customAssets?.[lower]?.coingeckoId) return customAssets[lower].coingeckoId!;
  if (COMMON_ASSET_ALIASES[lower]?.coingeckoId) return COMMON_ASSET_ALIASES[lower].coingeckoId!;
  if (COMMON_ASSET_ALIASES[heldId]?.coingeckoId) return COMMON_ASSET_ALIASES[heldId].coingeckoId!;
  if (COMMON_ASSET_ALIASES[lower]?.id) return COMMON_ASSET_ALIASES[lower].id;
  return lower;
}

export async function fetchAssetPrices(
  heldAssetIds: string[],
  privacyMode: PrivacyMode,
  currency: 'USD' | 'EUR' | 'GBP' = 'USD',
  customAssets?: Record<string, CustomAssetMeta>
): Promise<{ prices: Record<string, PriceRecord>; isRateLimited: boolean; error?: string }> {
  const result: Record<string, PriceRecord> = {};
  const now = Date.now();
  const vsCurrency = currency.toLowerCase();

  // Populate from existing currency-scoped cache first
  heldAssetIds.forEach((id) => {
    const canonical = resolveCanonicalCoinId(id, customAssets);
    const cached =
      memoryCache.get(cacheKey(vsCurrency, canonical)) ||
      memoryCache.get(cacheKey(vsCurrency, id)) ||
      memoryCache.get(cacheKey(vsCurrency, id.toLowerCase()));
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

  // Determine list of coin IDs to fetch (canonical IDs)
  const idsToFetch = new Set<string>();

  if (privacyMode === 'standard') {
    // Standard privacy mode: batch with top public assets to obfuscate held assets
    STANDARD_PRIVACY_ASSETS.forEach((a) => idsToFetch.add(a.coingeckoId));
    heldAssetIds.forEach((id) => {
      const canonical = resolveCanonicalCoinId(id, customAssets);
      idsToFetch.add(canonical);
    });
  } else {
    // Targeted privacy mode: only held assets
    heldAssetIds.forEach((id) => {
      const canonical = resolveCanonicalCoinId(id, customAssets);
      idsToFetch.add(canonical);
    });
  }

  // Filter out IDs that were refreshed recently (< 60s)
  const expiredIds = Array.from(idsToFetch).filter((id) => {
    const cached = memoryCache.get(cacheKey(vsCurrency, id));
    return !cached || now - cached.timestamp >= CACHE_TTL_MS / 2;
  });

  if (expiredIds.length === 0) {
    return { prices: result, isRateLimited: false };
  }

  const requestKey = `${vsCurrency}:${privacyMode}:${[...expiredIds].sort().join(',')}`;

  // Deduplicate concurrent requests for the same currency & asset set
  if (inFlightRequest && inFlightRequest.key === requestKey) {
    try {
      const concurrentPrices = await inFlightRequest.promise;
      return { prices: { ...result, ...concurrentPrices }, isRateLimited: Date.now() < rateLimitUntil };
    } catch {
      return { prices: result, isRateLimited: Date.now() < rateLimitUntil };
    }
  }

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

            memoryCache.set(cacheKey(vsCurrency, coinId), {
              price: priceStr,
              change24h: changeStr,
              timestamp: updatedNow,
            });

            // Also populate memory cache for known aliases of this coin
            for (const [aliasKey, aliasMeta] of Object.entries(COMMON_ASSET_ALIASES)) {
              if (aliasMeta.coingeckoId === coinId || aliasMeta.id === coinId) {
                memoryCache.set(cacheKey(vsCurrency, aliasKey), {
                  price: priceStr,
                  change24h: changeStr,
                  timestamp: updatedNow,
                });
              }
            }

            // Populate result for held assets matching coinId or canonical alias
            heldAssetIds.forEach((heldId) => {
              const canonical = resolveCanonicalCoinId(heldId, customAssets);
              const lower = heldId.toLowerCase();
              if (canonical === coinId || heldId === coinId || lower === coinId) {
                result[heldId] = {
                  price: priceStr,
                  change24h: changeStr,
                  lastUpdated: updatedNow,
                  source: 'live',
                };
              }
            });
          }
        }
      }

      // DexScreener fallback for assets with missing prices (e.g. Cardano / Base native tokens)
      const missingAssetIds = heldAssetIds.filter((id) => !result[id]?.price || result[id]?.price === '0');
      if (missingAssetIds.length > 0) {
        let usdToQuoteRate = 1;
        if (vsCurrency !== 'usd') {
          const usdStable =
            memoryCache.get(cacheKey(vsCurrency, 'usd-coin')) ||
            memoryCache.get(cacheKey(vsCurrency, 'tether'));
          if (usdStable) {
            usdToQuoteRate = parseFloat(usdStable.price) || 0;
          } else {
            // Fetch USD->vsCurrency rate via usd-coin before converting DexScreener USD prices
            const stablePrice = await fetchSingleCoinPrice('usd-coin', currency);
            usdToQuoteRate = stablePrice ? parseFloat(stablePrice.price) || 0 : 0;
          }
        }

        if (usdToQuoteRate > 0) {
          await Promise.allSettled(
            missingAssetIds.map(async (missingId) => {
              const lower = missingId.toLowerCase();
              const meta =
                customAssets?.[missingId] ||
                customAssets?.[lower] ||
                COMMON_ASSET_ALIASES[lower] ||
                COMMON_ASSET_ALIASES[missingId];
              const searchTerm = meta?.symbol || missingId;

              const dsController = new AbortController();
              const dsTimeout = setTimeout(() => dsController.abort(), 6000);
              try {
                const dsRes = await fetch(
                  `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(searchTerm)}`,
                  {
                    method: 'GET',
                    headers: { Accept: 'application/json' },
                    credentials: 'omit',
                    signal: dsController.signal,
                  }
                );
                clearTimeout(dsTimeout);
                if (!dsRes.ok) return;

                const dsData = await dsRes.json();
                if (!Array.isArray(dsData.pairs) || dsData.pairs.length === 0) return;

                const network = meta?.network?.toLowerCase();
                const pair =
                  dsData.pairs.find(
                    (p: any) =>
                      network &&
                      p.chainId?.toLowerCase() === network &&
                      (!meta?.symbol || p.baseToken?.symbol?.toUpperCase() === meta.symbol.toUpperCase())
                  ) ||
                  dsData.pairs.find(
                    (p: any) => !meta?.symbol || p.baseToken?.symbol?.toUpperCase() === meta.symbol.toUpperCase()
                  );

                if (pair?.priceUsd) {
                  const usdNum = parseFloat(String(pair.priceUsd));
                  if (!Number.isFinite(usdNum) || usdNum <= 0) return;
                  const convertedPrice = vsCurrency === 'usd' ? String(pair.priceUsd) : String(usdNum * usdToQuoteRate);
                  const changeStr = pair.priceChange?.h24 ? String(pair.priceChange.h24) : '0';
                  const ts = Date.now();
                  result[missingId] = {
                    price: convertedPrice,
                    change24h: changeStr,
                    lastUpdated: ts,
                    source: 'live',
                  };
                  memoryCache.set(cacheKey(vsCurrency, missingId), {
                    price: convertedPrice,
                    change24h: changeStr,
                    timestamp: ts,
                  });
                }
              } catch {
                clearTimeout(dsTimeout);
              }
            })
          );
        }
      }

      return result;
    } catch {
      clearTimeout(timeoutId);
      // Retain existing cache values
      return result;
    } finally {
      if (inFlightRequest?.key === requestKey) {
        inFlightRequest = null;
      }
    }
  })();

  inFlightRequest = { key: requestKey, promise: fetchPromise };

  try {
    const fetched = await fetchPromise;
    return { prices: fetched, isRateLimited: Date.now() < rateLimitUntil };
  } catch (err) {
    return { prices: result, isRateLimited: Date.now() < rateLimitUntil, error: (err as Error).message };
  }
}

/**
 * Public search for any coin on CoinGecko with 5-minute memory caching.
 */
export async function searchCoins(query: string): Promise<SearchCoinResult[]> {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed || trimmed.length < 1) return [];

  // Check memory cache first
  const cached = searchCache.get(trimmed);
  if (cached && Date.now() - cached.timestamp < 300_000) {
    return cached.results;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${COINGECKO_BASE_URL}/search?query=${encodeURIComponent(trimmed)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) return [];

    const data = await res.json();
    if (!data || !Array.isArray(data.coins)) return [];

    const results: SearchCoinResult[] = data.coins.slice(0, 8).map((c: any) => ({
      id: c.id,
      name: c.name,
      symbol: (c.symbol || '').toUpperCase(),
      thumb: c.thumb || '',
      large: c.large || '',
      marketCapRank: typeof c.market_cap_rank === 'number' ? c.market_cap_rank : null,
    }));

    searchCache.set(trimmed, { results, timestamp: Date.now() });
    return results;
  } catch {
    return [];
  }
}

/**
 * Fetches a single coin's current price and 24h change for instant autofill in modals.
 */
export async function fetchSingleCoinPrice(
  coingeckoId: string,
  currency: string = 'USD'
): Promise<{ price: string; change24h: string } | null> {
  const vsCurrency = currency.toLowerCase();
  const lower = coingeckoId.toLowerCase();
  const canonical = COMMON_ASSET_ALIASES[lower]?.coingeckoId || COMMON_ASSET_ALIASES[lower]?.id || lower;

  const cached = memoryCache.get(cacheKey(vsCurrency, canonical)) || memoryCache.get(cacheKey(vsCurrency, lower));
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return { price: cached.price, change24h: cached.change24h };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `${COINGECKO_BASE_URL}/simple/price?ids=${encodeURIComponent(canonical)}&vs_currencies=${vsCurrency}&include_24hr_change=true`,
      {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = await res.json();
    const coinData = data[canonical];
    if (coinData && typeof coinData[vsCurrency] === 'number') {
      const priceStr = coinData[vsCurrency].toString();
      const changeStr = typeof coinData[`${vsCurrency}_24h_change`] === 'number'
        ? coinData[`${vsCurrency}_24h_change`].toFixed(2)
        : '0';
      const now = Date.now();
      memoryCache.set(cacheKey(vsCurrency, canonical), { price: priceStr, change24h: changeStr, timestamp: now });
      memoryCache.set(cacheKey(vsCurrency, lower), { price: priceStr, change24h: changeStr, timestamp: now });
      return { price: priceStr, change24h: changeStr };
    }
  } catch {
    // fallback
  }
  return null;
}
