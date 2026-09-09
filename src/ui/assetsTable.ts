import { PortfolioSummary } from '../core/models';
import { formatCurrency, formatCrypto, formatPercentage } from '../core/decimal';
import { getAssetColor } from './chart';
import { store } from '../state/store';

export function renderAssetsTable(
  container: HTMLElement,
  summary: PortfolioSummary,
  currency: 'USD' | 'EUR' | 'GBP',
  isMasked: boolean,
  onAddTxClick: (assetId?: string) => void,
  onManualPriceClick: (assetId: string, currentPrice: string) => void
): void {
  if (summary.assets.length === 0) {
    container.innerHTML = `
      <div style="padding: 48px 24px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 14px;">
        <div style="width: 48px; height: 48px; border-radius: 50%; background: var(--bg-surface-3); display: flex; align-items: center; justify-content: center; color: var(--text-secondary);">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>
        <div>
          <h3 style="font-size: 1rem; font-weight: 600; color: var(--text-primary);">No Assets Tracked</h3>
          <p style="font-size: 0.8rem; color: var(--text-secondary); max-width: 320px; margin-top: 4px;">
            Record your first buy, transfer, or initial balance to begin local-first portfolio tracking.
          </p>
        </div>
        <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap; justify-content: center; margin-top: 6px;">
          <button id="btn-empty-add-tx" class="btn btn-primary btn-sm">
            + Add First Transaction
          </button>
          <button id="btn-empty-load-demo" class="btn btn-secondary btn-sm" title="Load sample transactions and accounts">
            ⚡ Load Demo Portfolio
          </button>
        </div>
      </div>
    `;

    container.querySelector('#btn-empty-add-tx')?.addEventListener('click', () => {
      onAddTxClick();
    });

    container.querySelector('#btn-empty-load-demo')?.addEventListener('click', async () => {
      const btn = container.querySelector('#btn-empty-load-demo') as HTMLButtonElement;
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Loading Demo...';
      }
      await store.loadDemoData();
    });
    return;
  }

  const rowsHtml = summary.assets
    .map((asset, idx) => {
      const color = getAssetColor(asset.assetId, idx);
      const isPnLPositive = parseFloat(asset.unrealizedPnL) >= 0;
      const is24hPositive = parseFloat(asset.change24h) >= 0;

      return `
        <tr data-asset-id="${asset.assetId}">
          <td>
            <div class="table-cell-asset">
              <div class="asset-icon-wrapper">
                ${
                  asset.iconUrl
                    ? `<img src="${asset.iconUrl}" alt="${asset.symbol}" class="asset-icon-img" loading="lazy" />
                       <div class="asset-icon-placeholder" style="display: none; background-color: ${color}20; color: ${color}; border-color: ${color}40;">
                         ${asset.symbol.slice(0, 3)}
                       </div>`
                    : `<div class="asset-icon-placeholder" style="background-color: ${color}20; color: ${color}; border-color: ${color}40;">
                         ${asset.symbol.slice(0, 3)}
                       </div>`
                }
              </div>
              <div class="asset-names">
                <div style="display: flex; align-items: center; gap: 6px;">
                  <span class="asset-symbol">${asset.symbol}</span>
                  ${
                    asset.network
                      ? `<span class="badge-network badge-network-${asset.network.toLowerCase()}">${asset.network}</span>`
                      : ''
                  }
                </div>
                <span class="asset-title">${asset.name}</span>
              </div>
            </div>
          </td>
          <td class="table-cell-num">
            <span style="font-weight: 600;">${formatCurrency(asset.currentPrice, currency, false)}</span>
          </td>
          <td>
            <span class="badge-pill ${is24hPositive ? 'badge-green' : 'badge-red'}">
              ${is24hPositive ? '↑' : '↓'} ${formatPercentage(asset.change24h, false)}
            </span>
          </td>
          <td class="table-cell-num">
            <span style="font-weight: 600;">${formatCrypto(asset.totalQuantity, 8, isMasked)}</span>
            <span style="font-size: 0.72rem; color: var(--text-secondary); margin-left: 4px;">${asset.symbol}</span>
          </td>
          <td class="table-cell-num">
            <span style="font-weight: 700; color: var(--text-primary);">${formatCurrency(asset.totalValue, currency, isMasked)}</span>
          </td>
          <td>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 0.78rem; font-weight: 600; min-width: 44px;">${formatPercentage(asset.allocationPercentage, isMasked)}</span>
              <div style="width: 50px; height: 4px; background: var(--bg-surface-3); border-radius: 99px; overflow: hidden;">
                <div style="width: ${Math.min(100, parseFloat(asset.allocationPercentage))}%; height: 100%; background: ${color};"></div>
              </div>
            </div>
          </td>
          <td class="table-cell-num">
            <span>${formatCurrency(asset.averageBuyPrice, currency, isMasked)}</span>
          </td>
          <td>
            <div style="display: flex; flex-direction: column;">
              <span class="table-cell-num" style="font-weight: 600; color: ${isPnLPositive ? 'var(--color-green-light)' : 'var(--color-red-light)'}">
                ${formatCurrency(asset.unrealizedPnL, currency, isMasked)}
              </span>
              <span style="font-size: 0.72rem; color: var(--text-secondary);">
                ${formatPercentage(asset.unrealizedPnLPercentage, isMasked)}
              </span>
            </div>
          </td>
          <td style="text-align: right;">
            <div style="display: inline-flex; gap: 6px;">
              <button class="btn btn-secondary btn-sm btn-action-add" data-asset="${asset.assetId}" title="Add Transaction">
                +
              </button>
              <button class="btn btn-secondary btn-sm btn-action-price" data-asset="${asset.assetId}" data-price="${asset.currentPrice}" title="Set Manual Price Override">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 20h9"></path>
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                </svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="table-container">
      <table class="table-modern">
        <thead>
          <tr>
            <th>Asset</th>
            <th>Market Price</th>
            <th>24h Change</th>
            <th>Holding</th>
            <th>Value</th>
            <th>Alloc</th>
            <th>Avg Buy Price</th>
            <th>Unrealized PnL</th>
            <th style="text-align: right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;

  // Attach button events
  container.querySelectorAll('.btn-action-add').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const assetId = (e.currentTarget as HTMLElement).dataset.asset;
      onAddTxClick(assetId);
    });
  });

  container.querySelectorAll('.btn-action-price').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const assetId = (e.currentTarget as HTMLElement).dataset.asset;
      const currentPrice = (e.currentTarget as HTMLElement).dataset.price || '0';
      if (assetId) {
        onManualPriceClick(assetId, currentPrice);
      }
    });
  });

  // Attach image error handlers without CSP inline script violations
  container.querySelectorAll<HTMLImageElement>('.asset-icon-img').forEach((img) => {
    img.addEventListener('error', () => {
      img.style.display = 'none';
      const placeholder = img.nextElementSibling as HTMLElement;
      if (placeholder) {
        placeholder.style.display = 'flex';
      }
    });
  });
}
