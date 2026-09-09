import { Transaction, Account } from '../core/models';
import { formatCurrency, formatCrypto } from '../core/decimal';
import { getAssetSymbol } from '../core/portfolio';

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

  const rows = sorted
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

      return `
        <tr>
          <td style="font-size: 0.78rem; color: var(--text-secondary);">${dateStr}</td>
          <td><span class="tx-badge ${typeBadgeClass}">${typeLabel}</span></td>
          <td class="table-cell-num" style="font-weight: 600;">
            ${formatCrypto(tx.quantity, 8, isMasked)} ${getAssetSymbol(tx.assetId)}
          </td>
          <td class="table-cell-num">${formatCurrency(tx.unitPrice, currency, isMasked)}</td>
          <td class="table-cell-num" style="font-weight: 600; color: #ffffff;">
            ${formatCurrency(totalFiat, currency, isMasked)}
          </td>
          <td style="font-size: 0.78rem;">${accountDesc}</td>
          <td class="table-cell-num" style="font-size: 0.78rem; color: var(--text-secondary);">
            ${parseFloat(tx.feeAmount) > 0 ? formatCurrency(tx.feeAmount, currency, isMasked) : '—'}
          </td>
          <td style="font-size: 0.75rem; color: var(--text-muted); max-width: 140px; overflow: hidden; text-overflow: ellipsis;">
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

  container.innerHTML = `
    <div class="table-container">
      <table class="table-modern">
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th>Amount</th>
            <th>Price</th>
            <th>Total Value</th>
            <th>Account</th>
            <th>Fee</th>
            <th>Notes</th>
            <th style="text-align: right;">Delete</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
  `;

  container.querySelectorAll('.btn-delete-tx').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = (e.currentTarget as HTMLElement).dataset.id;
      if (id && confirm('Are you sure you want to delete this transaction?')) {
        onDeleteTx(id);
      }
    });
  });
}
