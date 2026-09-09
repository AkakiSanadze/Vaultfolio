import { Transaction, Account } from '../core/models';
import { formatCurrency, formatCrypto } from '../core/decimal';
import { getAssetSymbol, getAssetNetwork } from '../core/portfolio';

const PAGE_SIZE = 25;
let currentTxPage = 1;

export function renderTransactionsTable(
  container: HTMLElement,
  transactions: Transaction[],
  accounts: Account[],
  currency: 'USD' | 'EUR' | 'GBP',
  isMasked: boolean,
  onDeleteTx: (id: string) => void
): void {
  if (transactions.length === 0) {
    container.innerHTML = `
      <div style="padding: 32px 16px; text-align: center; color: var(--text-secondary); font-size: 0.85rem;">
        No transactions recorded yet.
      </div>
    `;
    return;
  }

  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));

  const sorted = [...transactions].sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
  );

  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
  if (currentTxPage > totalPages) {
    currentTxPage = Math.max(1, totalPages);
  }

  const startIdx = (currentTxPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, sorted.length);
  const pageItems = sorted.slice(startIdx, endIdx);

  // Desktop rows
  const desktopRows = pageItems
    .map((tx) => {
      const typeBadgeClass =
        tx.type === 'buy'
          ? 'tx-badge-buy'
          : tx.type === 'sell'
          ? 'tx-badge-sell'
          : tx.type === 'transfer'
          ? 'tx-badge-transfer'
          : 'tx-badge-initial';

      const typeLabel =
        tx.type === 'buy'
          ? 'BUY'
          : tx.type === 'sell'
          ? 'SELL'
          : tx.type === 'transfer'
          ? 'TRANSFER'
          : 'INITIAL';

      const dateStr = new Date(tx.occurredAt).toLocaleString(undefined, {
        dateStyle: 'short',
        timeStyle: 'short',
      });

      const fromAccountName = accountMap.get(tx.accountId) || 'Unknown';
      const toAccountName = tx.toAccountId ? accountMap.get(tx.toAccountId) || 'Unknown' : null;
      const accountDesc = toAccountName ? `${fromAccountName} → ${toAccountName}` : fromAccountName;

      const totalFiat = (parseFloat(tx.quantity) * parseFloat(tx.unitPrice)).toString();
      const symbol = getAssetSymbol(tx.assetId);
      const network = tx.network || getAssetNetwork(tx.assetId);

      return `
        <tr>
          <td style="font-size: 0.78rem; color: var(--text-secondary);">${dateStr}</td>
          <td><span class="tx-badge ${typeBadgeClass}">${typeLabel}</span></td>
          <td class="table-cell-num" style="font-weight: 600;">
            <div style="display: flex; align-items: center; justify-content: flex-end; gap: 6px;">
              <span>${formatCrypto(tx.quantity, 8, isMasked)} ${symbol}</span>
              ${
                network
                  ? `<span class="badge-network badge-network-${network.toLowerCase()}">${network}</span>`
                  : ''
              }
            </div>
          </td>
          <td class="table-cell-num">${formatCurrency(tx.unitPrice, currency, isMasked)}</td>
          <td class="table-cell-num" style="font-weight: 600; color: var(--text-primary);">
            ${formatCurrency(totalFiat, currency, isMasked)}
          </td>
          <td style="font-size: 0.78rem;">${accountDesc}</td>
          <td class="table-cell-num" style="font-size: 0.78rem; color: var(--text-secondary);">
            ${parseFloat(tx.feeAmount) > 0 ? formatCurrency(tx.feeAmount, currency, isMasked) : '—'}
          </td>
          <td style="font-size: 0.75rem; color: var(--text-muted); max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${tx.notes || ''}">
            ${tx.notes || '—'}
          </td>
          <td style="text-align: right;">
            <button class="btn btn-danger btn-sm btn-delete-tx" data-id="${tx.id}" title="Delete transaction">
              ×
            </button>
          </td>
        </tr>
      `;
    })
    .join('');

  // Mobile cards
  const mobileCards = pageItems
    .map((tx) => {
      const typeBadgeClass =
        tx.type === 'buy'
          ? 'tx-badge-buy'
          : tx.type === 'sell'
          ? 'tx-badge-sell'
          : tx.type === 'transfer'
          ? 'tx-badge-transfer'
          : 'tx-badge-initial';

      const typeLabel =
        tx.type === 'buy'
          ? 'BUY'
          : tx.type === 'sell'
          ? 'SELL'
          : tx.type === 'transfer'
          ? 'TRANSFER'
          : 'INITIAL';

      const dateStr = new Date(tx.occurredAt).toLocaleString(undefined, {
        dateStyle: 'short',
        timeStyle: 'short',
      });

      const fromAccountName = accountMap.get(tx.accountId) || 'Unknown';
      const toAccountName = tx.toAccountId ? accountMap.get(tx.toAccountId) || 'Unknown' : null;
      const accountDesc = toAccountName ? `${fromAccountName} → ${toAccountName}` : fromAccountName;

      const totalFiat = (parseFloat(tx.quantity) * parseFloat(tx.unitPrice)).toString();
      const symbol = getAssetSymbol(tx.assetId);
      const network = tx.network || getAssetNetwork(tx.assetId);

      return `
        <div class="mobile-tx-card" data-id="${tx.id}">
          <div class="mobile-tx-top">
            <div class="mobile-tx-left-meta">
              <span class="tx-badge ${typeBadgeClass}">${typeLabel}</span>
              <span class="mobile-tx-date">${dateStr}</span>
            </div>
            <div class="mobile-tx-fiat tabular-nums">
              ${formatCurrency(totalFiat, currency, isMasked)}
            </div>
          </div>

          <div class="mobile-tx-mid">
            <div class="mobile-tx-crypto">
              <span class="tabular-nums" style="font-weight: 600;">${formatCrypto(tx.quantity, 6, isMasked)} ${symbol}</span>
              ${network ? `<span class="badge-network badge-network-${network.toLowerCase()}">${network}</span>` : ''}
            </div>
            <div class="mobile-tx-price tabular-nums">
              @ ${formatCurrency(tx.unitPrice, currency, isMasked)}
            </div>
          </div>

          <div class="mobile-tx-bot">
            <div class="mobile-tx-account-line">
              <span class="mobile-tx-account-name">${accountDesc}</span>
              ${parseFloat(tx.feeAmount) > 0 ? `<span class="mobile-tx-fee-tag">Fee: ${formatCurrency(tx.feeAmount, currency, isMasked)}</span>` : ''}
              ${tx.notes ? `<span class="mobile-tx-notes-tag" title="${tx.notes}">${tx.notes}</span>` : ''}
            </div>
            <button class="btn btn-danger btn-sm btn-delete-tx" data-id="${tx.id}" title="Delete transaction">
              ✕
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  const paginationHtml =
    totalPages > 1
      ? `
    <div class="table-pagination">
      <span>Showing ${startIdx + 1}–${endIdx} of ${sorted.length} transactions</span>
      <div class="table-pagination-controls">
        <button id="btn-tx-prev" class="btn btn-secondary btn-sm" ${currentTxPage === 1 ? 'disabled' : ''}>
          ← Previous
        </button>
        <span style="font-weight: 600; padding: 0 4px;">Page ${currentTxPage} of ${totalPages}</span>
        <button id="btn-tx-next" class="btn btn-secondary btn-sm" ${currentTxPage === totalPages ? 'disabled' : ''}>
          Next →
        </button>
      </div>
    </div>
  `
      : `
    <div class="table-pagination">
      <span>Showing ${sorted.length} transaction${sorted.length === 1 ? '' : 's'}</span>
    </div>
  `;

  container.innerHTML = `
    <!-- Desktop Table (>= 769px) -->
    <div class="table-container desktop-table-view">
      <table class="table-modern">
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th style="text-align: right;">Amount & Network</th>
            <th style="text-align: right;">Price</th>
            <th style="text-align: right;">Total Value</th>
            <th>Account</th>
            <th style="text-align: right;">Fee</th>
            <th>Notes</th>
            <th style="text-align: right;">Delete</th>
          </tr>
        </thead>
        <tbody>
          ${desktopRows}
        </tbody>
      </table>
    </div>

    <!-- Mobile Native List (<= 768px) -->
    <div class="mobile-tx-list">
      ${mobileCards}
    </div>

    ${paginationHtml}
  `;

  // Attach delete listeners
  container.querySelectorAll('.btn-delete-tx').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = (e.currentTarget as HTMLElement).dataset.id;
      if (id && confirm('Are you sure you want to delete this transaction?')) {
        onDeleteTx(id);
      }
    });
  });

  // Attach pagination listeners
  container.querySelector('#btn-tx-prev')?.addEventListener('click', () => {
    if (currentTxPage > 1) {
      currentTxPage--;
      renderTransactionsTable(container, transactions, accounts, currency, isMasked, onDeleteTx);
    }
  });

  container.querySelector('#btn-tx-next')?.addEventListener('click', () => {
    if (currentTxPage < totalPages) {
      currentTxPage++;
      renderTransactionsTable(container, transactions, accounts, currency, isMasked, onDeleteTx);
    }
  });
}
