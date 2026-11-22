import Decimal from 'decimal.js';
import {
  DecryptedVault,
  PortfolioSummary,
  AssetSummary,
  PriceRecord,
  Transaction,
  CustomAssetMeta,
  STANDARD_PRIVACY_ASSETS,
  COMMON_ASSET_ALIASES,
} from './models';
import { toDecimal, add, sub, mul, div, isZero, isPositive } from './decimal';

interface PurchaseLot {
  quantity: Decimal;
  remainingQuantity: Decimal;
  unitPrice: Decimal;
  feeAmount: Decimal;
}

export function calculatePortfolioSummary(
  vault: DecryptedVault,
  prices: Record<string, PriceRecord>
): PortfolioSummary {
  const { transactions, accounts, manualPrices } = vault;

  // Sort transactions chronologically and group by assetId in a single pass
  const sortedTx = [...transactions].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );

  const txByAsset = new Map<string, Transaction[]>();
  for (const tx of sortedTx) {
    const list = txByAsset.get(tx.assetId);
    if (list) {
      list.push(tx);
    } else {
      txByAsset.set(tx.assetId, [tx]);
    }
  }

  const assetSummaries: AssetSummary[] = [];

  txByAsset.forEach((txList, assetId) => {
    let totalQty = new Decimal(0);
    const lots: PurchaseLot[] = [];
    const accountBalances = new Map<string, Decimal>();

    // Initialize account balances for this asset
    accounts.forEach((acc) => accountBalances.set(acc.id, new Decimal(0)));

    txList.forEach((tx) => {
      const qty = toDecimal(tx.quantity);
      const unitPrice = toDecimal(tx.unitPrice);
      const fee = toDecimal(tx.feeAmount);

      switch (tx.type) {
        case 'initial_balance':
        case 'buy': {
          totalQty = add(totalQty, qty);
          const currentAccBal = accountBalances.get(tx.accountId) || new Decimal(0);
          accountBalances.set(tx.accountId, add(currentAccBal, qty));

          lots.push({
            quantity: qty,
            remainingQuantity: qty,
            unitPrice: unitPrice,
            feeAmount: fee,
          });
          break;
        }

        case 'sell': {
          totalQty = sub(totalQty, qty);
          const currentAccBal = accountBalances.get(tx.accountId) || new Decimal(0);
          accountBalances.set(tx.accountId, sub(currentAccBal, qty));

          // FIFO consumption of purchase lots
          let qtyToDeduct = qty;
          for (const lot of lots) {
            if (isZero(qtyToDeduct)) break;
            if (isZero(lot.remainingQuantity)) continue;

            if (lot.remainingQuantity.greaterThanOrEqualTo(qtyToDeduct)) {
              lot.remainingQuantity = sub(lot.remainingQuantity, qtyToDeduct);
              qtyToDeduct = new Decimal(0);
            } else {
              qtyToDeduct = sub(qtyToDeduct, lot.remainingQuantity);
              lot.remainingQuantity = new Decimal(0);
            }
          }
          break;
        }

        case 'transfer': {
          // Decrement source, increment destination
          const fromBal = accountBalances.get(tx.accountId) || new Decimal(0);
          accountBalances.set(tx.accountId, sub(fromBal, qty));

          if (tx.toAccountId) {
            const toBal = accountBalances.get(tx.toAccountId) || new Decimal(0);
            accountBalances.set(tx.toAccountId, add(toBal, qty));
          }
          break;
        }
      }
    });

    // Skip assets with zero balance if needed, or keep if quantity > 0
    if (totalQty.lessThanOrEqualTo(0) && vault.settings.hideZeroBalances) {
      return;
    }

    // Calculate remaining cost basis (FIFO)
    let totalCostBasis = new Decimal(0);
    let remainingLotQty = new Decimal(0);

    lots.forEach((lot) => {
      if (isPositive(lot.remainingQuantity)) {
        // Cost portion = remainingQuantity * unitPrice + proportionate fee
        const itemCost = mul(lot.remainingQuantity, lot.unitPrice);
        const propFee = lot.quantity.isZero()
          ? new Decimal(0)
          : mul(lot.feeAmount, div(lot.remainingQuantity, lot.quantity));
        totalCostBasis = add(totalCostBasis, add(itemCost, propFee));
        remainingLotQty = add(remainingLotQty, lot.remainingQuantity);
      }
    });

    // If initial_balance without unit price, cost basis is 0
    const averageBuyPrice = isPositive(remainingLotQty)
      ? div(totalCostBasis, remainingLotQty)
      : new Decimal(0);

    // Determine current price: check manualPrices first, then live/cached prices (with alias/canonical fallback)
    const lower = assetId.toLowerCase();
    const canonical = COMMON_ASSET_ALIASES[lower]?.coingeckoId || COMMON_ASSET_ALIASES[lower]?.id || lower;

    const manualPrice = manualPrices[assetId] || manualPrices[lower] || manualPrices[canonical];
    const priceRec = prices[assetId] || prices[lower] || prices[canonical];

    let currentPriceStr = manualPrice || (priceRec ? priceRec.price : '0');
    let change24hStr = priceRec ? (priceRec.change24h || '0') : '0';

    const currentPrice = toDecimal(currentPriceStr);
    const change24h = toDecimal(change24hStr);
    const totalValue = mul(totalQty, currentPrice);

    const unrealizedPnL = sub(totalValue, totalCostBasis);
    const unrealizedPnLPercentage = isPositive(totalCostBasis)
      ? mul(div(unrealizedPnL, totalCostBasis), 100)
      : new Decimal(0);

    // 24h change value: totalValue - (totalValue / (1 + change24h / 100))
    const factor = add(1, div(change24h, 100));
    const change24hValue = factor.greaterThan(0)
      ? sub(totalValue, div(totalValue, factor))
      : new Decimal(0);

    // Resolve name, symbol, iconUrl, and network
    const known = STANDARD_PRIVACY_ASSETS.find((a) => a.id === assetId || a.coingeckoId === assetId || a.symbol.toLowerCase() === lower);
    const alias = COMMON_ASSET_ALIASES[lower] || COMMON_ASSET_ALIASES[known?.coingeckoId || ''];
    const custom = vault.customAssets?.[assetId] || vault.customAssets?.[lower] || (alias ? vault.customAssets?.[alias.id] : undefined);

    const symbol = known?.symbol || alias?.symbol || custom?.symbol || assetId.toUpperCase();
    const name = known?.name || alias?.name || custom?.name || (assetId.charAt(0).toUpperCase() + assetId.slice(1));
    const iconUrl = known?.iconUrl || alias?.iconUrl || custom?.iconUrl;
    const network = known?.network || alias?.network || custom?.network;

    const accountsBreakdown = accounts
      .map((acc) => ({
        accountId: acc.id,
        accountName: acc.name,
        quantity: (accountBalances.get(acc.id) || new Decimal(0)).toString(),
      }))
      .filter((b) => !isZero(b.quantity));

    assetSummaries.push({
      assetId,
      symbol,
      name,
      iconUrl,
      network,
      totalQuantity: totalQty.toString(),
      currentPrice: currentPrice.toString(),
      totalValue: totalValue.toString(),
      allocationPercentage: '0', // Will be calculated after total portfolio value
      averageBuyPrice: averageBuyPrice.toString(),
      totalCostBasis: totalCostBasis.toString(),
      unrealizedPnL: unrealizedPnL.toString(),
      unrealizedPnLPercentage: unrealizedPnLPercentage.toString(),
      change24h: change24h.toString(),
      change24hValue: change24hValue.toString(),
      accountsBreakdown,
    });
  });

  // Calculate total portfolio values
  let totalPortfolioValue = new Decimal(0);
  let totalPortfolioCostBasis = new Decimal(0);
  let totalPortfolio24hChangeValue = new Decimal(0);

  assetSummaries.forEach((a) => {
    totalPortfolioValue = add(totalPortfolioValue, toDecimal(a.totalValue));
    totalPortfolioCostBasis = add(totalPortfolioCostBasis, toDecimal(a.totalCostBasis));
    totalPortfolio24hChangeValue = add(
      totalPortfolio24hChangeValue,
      toDecimal(a.change24hValue)
    );
  });

  // Calculate allocations
  assetSummaries.forEach((a) => {
    if (isPositive(totalPortfolioValue)) {
      const alloc = mul(div(toDecimal(a.totalValue), totalPortfolioValue), 100);
      a.allocationPercentage = alloc.toFixed(2);
    } else {
      a.allocationPercentage = '0.00';
    }
  });

  // Sort assets by total value descending
  assetSummaries.sort((a, b) =>
    toDecimal(b.totalValue).minus(toDecimal(a.totalValue)).toNumber()
  );

  const totalUnrealizedPnL = sub(totalPortfolioValue, totalPortfolioCostBasis);
  const totalUnrealizedPnLPercentage = isPositive(totalPortfolioCostBasis)
    ? mul(div(totalUnrealizedPnL, totalPortfolioCostBasis), 100)
    : new Decimal(0);

  const prevTotalPortfolioValue = sub(totalPortfolioValue, totalPortfolio24hChangeValue);
  const total24hChangePercentage = isPositive(prevTotalPortfolioValue)
    ? mul(div(totalPortfolio24hChangeValue, prevTotalPortfolioValue), 100)
    : new Decimal(0);

  return {
    totalValue: totalPortfolioValue.toString(),
    totalCostBasis: totalPortfolioCostBasis.toString(),
    totalUnrealizedPnL: totalUnrealizedPnL.toString(),
    totalUnrealizedPnLPercentage: totalUnrealizedPnLPercentage.toString(),
    total24hChangeValue: totalPortfolio24hChangeValue.toString(),
    total24hChangePercentage: total24hChangePercentage.toString(),
    assets: assetSummaries,
  };
}

export function getAssetSymbol(
  assetId: string,
  customAssets?: Record<string, CustomAssetMeta>
): string {
  const lower = assetId.toLowerCase();
  const known = STANDARD_PRIVACY_ASSETS.find((a) => a.id === assetId || a.coingeckoId === assetId || a.symbol.toLowerCase() === lower);
  if (known) return known.symbol;
  const alias = COMMON_ASSET_ALIASES[lower];
  if (alias) return alias.symbol;
  const custom = customAssets?.[assetId] || customAssets?.[lower];
  if (custom?.symbol) return custom.symbol;
  return assetId.toUpperCase();
}

export function getAssetNetwork(
  assetId: string,
  customAssets?: Record<string, CustomAssetMeta>
): string | undefined {
  const lower = assetId.toLowerCase();
  const known = STANDARD_PRIVACY_ASSETS.find((a) => a.id === assetId || a.coingeckoId === assetId || a.symbol.toLowerCase() === lower);
  if (known?.network) return known.network;
  const alias = COMMON_ASSET_ALIASES[lower];
  if (alias?.network) return alias.network;
  const custom = customAssets?.[assetId] || customAssets?.[lower];
  if (custom?.network) return custom.network;
  return undefined;
}

export function getAccountAssetBalance(
  vault: DecryptedVault,
  accountId: string,
  assetId: string
): Decimal {
  let bal = new Decimal(0);
  const targetId = assetId.toLowerCase();
  for (const tx of vault.transactions) {
    const txAsset = tx.assetId.toLowerCase();
    if (txAsset !== targetId) continue;
    const qty = toDecimal(tx.quantity);

    if (tx.accountId === accountId) {
      if (tx.type === 'buy' || tx.type === 'initial_balance') {
        bal = bal.plus(qty);
      } else if (tx.type === 'sell' || tx.type === 'transfer') {
        bal = bal.minus(qty);
      }
    } else if (tx.toAccountId === accountId && tx.type === 'transfer') {
      bal = bal.plus(qty);
    }
  }
  return bal;
}

