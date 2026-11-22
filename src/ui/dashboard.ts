import { store, AppState } from '../state/store';
import { calculatePortfolioSummary } from '../core/portfolio';
import { formatCurrency, formatPercentage } from '../core/decimal';
import { DonutChart, getAssetColor } from './chart';
import { renderAssetsTable } from './assetsTable';
import { renderTransactionsTable } from './transactionsTable';
import { openAddTxModal, openManualPriceModal, populateAccountsList, openEditAccountModal } from './modals';
import { cycleTheme, getStoredTheme } from '../core/theme';
import { CHAINS_CONFIG, getExplorerUrl, shortenAddress } from '../core/onchain';
import { escapeHtml } from './escape';



let donutChartInstance: DonutChart | null = null;

export function renderDashboard(container: HTMLElement, state: AppState): void {
  if (!state.vault) return;

  // Preserve scroll positions before re-rendering
  const holdingsScrollLeft = container.querySelector('#holdings-table-mount .table-container')?.scrollLeft || 0;
  const txScrollLeft = container.querySelector('#transactions-table-mount .table-container')?.scrollLeft || 0;
  const prevScrollY = window.scrollY;

  const { vault, prices, isMasked, isPro, priceStatus, autoLockCountdownSec, isSaving } = state;
  const currency = vault.settings.currency;
  const summary = calculatePortfolioSummary(vault, prices);

  const is24hPos = parseFloat(summary.total24hChangePercentage) >= 0;
  const isPnLPos = parseFloat(summary.totalUnrealizedPnL) >= 0;

  const lockMinutes = Math.floor(autoLockCountdownSec / 60);
  const lockSeconds = (autoLockCountdownSec % 60).toString().padStart(2, '0');

  const currentTheme = vault.settings.theme || getStoredTheme();
  let themeIconSvg = '';
  let themeTitle = '';
  if (currentTheme === 'light') {
    themeTitle = 'Theme: Light (Click to switch to Dark)';
    themeIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
  } else if (currentTheme === 'dark') {
    themeTitle = 'Theme: Dark (Click to switch to System)';
    themeIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
  } else {
    themeTitle = 'Theme: System Auto (Click to switch to Light)';
    themeIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>`;
  }

  container.innerHTML = `
    <!-- Top Navigation Header -->
    <header class="app-header">
      <div class="header-inner">
        <div class="brand-group">
          <div class="brand-logo">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            </svg>
          </div>
          <div class="brand-info">
            <div class="brand-title">
              VAULTFOLIO
              <span class="brand-badge">${isPro ? 'PRO' : 'FREE'}</span>
            </div>
            <span class="brand-tagline">Confidential Local-First Tracker</span>
          </div>
        </div>

        <div class="header-controls">
          <!-- Save Status -->
          <div class="status-pill" title="Local IndexedDB sync status">
            <span class="status-indicator ${isSaving ? 'saving' : 'live'}"></span>
            <span>${isSaving ? 'Saving...' : 'Saved (AES-256)'}</span>
          </div>

          <!-- Price API Status -->
          <div class="status-pill" title="Price API Mode: ${vault.settings.privacyMode.toUpperCase()}">
            <span class="status-indicator ${priceStatus}"></span>
            <span>${priceStatus === 'live' ? 'Live Prices' : priceStatus === 'cache' ? 'Cached Prices' : priceStatus === 'error' ? 'Price Error' : 'Offline'}</span>
          </div>

          <!-- Auto-Lock Timer -->
          <div class="status-pill" title="Auto-locks on inactivity">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            <span id="autolock-countdown-display" class="tabular-nums">${lockMinutes}:${lockSeconds}</span>
          </div>

          <!-- Privacy Mode Eye Toggle -->
          <button id="btn-toggle-privacy" class="btn btn-icon ${isMasked ? 'btn-accent' : ''}" title="${isMasked ? 'Show Balances' : 'Hide Balances (Privacy Mask)'}">
            ${
              isMasked
                ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                     <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                     <line x1="1" y1="1" x2="23" y2="23"></line>
                   </svg>`
                : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                     <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                     <circle cx="12" cy="12" r="3"></circle>
                   </svg>`
            }
          </button>

          <!-- Accounts Manager -->
          <button id="btn-open-accounts" class="btn btn-secondary btn-sm" title="Manage Accounts">
            Accounts
          </button>

          <!-- Backup & Restore -->
          <button id="btn-open-backup" class="btn btn-secondary btn-sm" title="Export/Import .vault">
            Backup
          </button>

          <!-- Pro License -->
          <button id="btn-open-license" class="btn ${isPro ? 'btn-secondary' : 'btn-accent'} btn-sm">
            ${isPro ? 'Pro Active' : 'Upgrade Pro'}
          </button>

          <!-- Theme Toggle (System / Dark / Light) -->
          <button id="btn-toggle-theme" class="btn btn-icon" title="${themeTitle}">
            ${themeIconSvg}
          </button>

          <!-- Settings -->
          <button id="btn-open-settings" class="btn btn-icon" title="Vault Settings">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
          </button>

          <!-- Lock Now -->
          <button id="btn-lock-now" class="btn btn-secondary btn-sm" title="Lock and purge RAM">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
            Lock
          </button>
        </div>
      </div>
    </header>

    <!-- Main Container -->
    <main class="app-container ${isMasked ? 'is-masked' : ''}">
      <!-- Hero KPI Summary Grid -->
      <section class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Total Portfolio Value</span>
          <span class="kpi-value tabular-nums maskable">${formatCurrency(summary.totalValue, currency, isMasked)}</span>
          <div class="kpi-subvalue">
            <span class="badge-pill ${is24hPos ? 'badge-green' : 'badge-red'} tabular-nums">
              ${is24hPos ? '↑' : '↓'} ${formatPercentage(summary.total24hChangePercentage, false)} (24h)
            </span>
            <span class="tabular-nums maskable" style="color: var(--text-secondary);">
              ${formatCurrency(summary.total24hChangeValue, currency, isMasked)}
            </span>
          </div>
        </div>

        <div class="kpi-card">
          <span class="kpi-label">Cost Basis (FIFO)</span>
          <span class="kpi-value tabular-nums maskable">${formatCurrency(summary.totalCostBasis, currency, isMasked)}</span>
          <div class="kpi-subvalue">
            <span style="color: var(--text-secondary);">Total Net Invested</span>
          </div>
        </div>

        <div class="kpi-card">
          <span class="kpi-label">Unrealized Profit / Loss</span>
          <span class="kpi-value tabular-nums maskable" style="color: ${isPnLPos ? 'var(--color-green-light)' : 'var(--color-red-light)'};">
            ${formatCurrency(summary.totalUnrealizedPnL, currency, isMasked)}
          </span>
          <div class="kpi-subvalue">
            <span class="badge-pill ${isPnLPos ? 'badge-green' : 'badge-red'} tabular-nums">
              ${formatPercentage(summary.totalUnrealizedPnLPercentage, false)} Return
            </span>
          </div>
        </div>

        <div class="kpi-card">
          <span class="kpi-label">Tracked Accounts</span>
          <span class="kpi-value tabular-nums">${vault.accounts.length}</span>
          <div class="kpi-subvalue">
            <span style="color: var(--text-secondary);">${vault.transactions.length} total transactions</span>
          </div>
        </div>
      </section>

      <!-- Dashboard Two Column Grid -->
      <section class="dashboard-grid">
        <!-- Left: Donut Chart & Accounts Summary -->
        <div style="display: flex; flex-direction: column; gap: 20px;">
          <!-- Asset Allocation Donut Card -->
          <div class="card chart-card">
            <div class="card-header" style="width: 100%;">
              <span class="card-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path>
                  <path d="M22 12A10 10 0 0 0 12 2v10z"></path>
                </svg>
                Asset Allocation
              </span>
            </div>
            <div class="card-body" style="width: 100%; align-items: center;">
              <div class="chart-wrapper">
                <canvas id="allocation-chart" class="chart-canvas"></canvas>
                <div class="chart-center-text">
                  <div id="chart-center-val" class="chart-center-val tabular-nums maskable">
                    ${summary.assets.length > 0 ? escapeHtml(summary.assets[0].symbol) : '—'}
                  </div>
                  <div id="chart-center-sub" class="chart-center-sub">Top Asset</div>
                </div>
              </div>

              <!-- Accessible Legend -->
              <div class="chart-legend">
                ${summary.assets
                  .slice(0, 5)
                  .map(
                    (a, idx) => `
                  <div class="legend-row">
                    <div class="legend-left">
                      <span class="legend-dot" style="background-color: ${getAssetColor(a.assetId, idx)};"></span>
                      <span style="font-weight: 600;">${escapeHtml(a.symbol)}</span>
                      <span style="color: var(--text-secondary); font-size: 0.72rem;">${escapeHtml(a.name)}</span>
                    </div>
                    <span class="legend-pct tabular-nums maskable">${formatPercentage(a.allocationPercentage, isMasked, false)}</span>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>
          </div>

          <!-- Accounts Quick Summary Card -->
          <div class="card">
            <div class="card-header">
              <span class="card-title">Storage Accounts</span>
              <div style="display: flex; gap: 6px;">
                <button id="btn-card-sync-accounts" class="btn btn-secondary btn-sm" title="Sync all on-chain accounts">🔄 Sync All</button>
                <button id="btn-card-add-account" class="btn btn-secondary btn-sm">+ Account</button>
              </div>
            </div>
            <div class="card-body" style="gap: 10px; padding: 14px 20px;">
              ${vault.accounts
                .map((acc) => {
                  const hasOnChain = acc.chain && acc.address;
                  const chainCfg = hasOnChain ? CHAINS_CONFIG[acc.chain!] : null;
                  const explorerUrl = hasOnChain ? getExplorerUrl(acc.chain!, acc.address!) : null;
                  const shortAddr = hasOnChain ? shortenAddress(acc.address!) : null;

                  return `
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: var(--bg-surface-2); border-radius: var(--radius-md); border: 1px solid var(--border-subtle);">
                      <div style="min-width: 0;">
                        <div style="font-weight: 600; font-size: 0.85rem; color: var(--text-primary); display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                          <span>${escapeHtml(acc.name)}</span>
                          ${chainCfg ? `<span class="badge-network badge-network-${chainCfg.id}">${chainCfg.name}</span>` : ''}
                        </div>
                        <div style="font-size: 0.7rem; color: var(--text-secondary); text-transform: uppercase; margin-top: 2px;">
                          ${acc.type.replace('_', ' ')}
                          ${shortAddr ? ` • <span style="font-family: monospace; color: var(--accent);">${escapeHtml(shortAddr)}</span>` : ''}
                        </div>
                      </div>
                      <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                        ${
                          hasOnChain
                            ? `
                          <button type="button" class="btn btn-icon btn-sm btn-dash-sync-account" data-account-id="${acc.id}" title="Sync on-chain balance" style="width: 28px; height: 28px; font-size: 0.7rem;">
                            🔄
                          </button>
                          <a href="${explorerUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-icon btn-sm" title="View address in Explorer" style="width: 28px; height: 28px; font-size: 0.7rem; text-decoration: none;">
                            🔗
                          </a>
                        `
                            : ''
                        }
                        <button type="button" class="btn btn-icon btn-sm btn-dash-edit-account" data-account-id="${acc.id}" title="Edit account & link address" style="width: 28px; height: 28px; font-size: 0.72rem;">
                          ✏️
                        </button>
                        <span class="status-indicator live" title="Active"></span>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>

        <!-- Right: Holdings & Transactions Tabs -->
        <div style="display: flex; flex-direction: column; gap: 20px;">
          <!-- Holdings Table Card -->
          <div class="card">
            <div class="card-header">
              <span class="card-title">
                Portfolio Holdings
                <span class="badge-pill badge-neutral tabular-nums">${summary.assets.length}</span>
              </span>
              <button id="btn-add-tx-top" class="btn btn-primary btn-sm">
                + Add Transaction
              </button>
            </div>
            <div class="card-body" style="padding: 0;">
              <div id="holdings-table-mount"></div>
            </div>
          </div>

          <!-- Transactions Log Card -->
          <div class="card">
            <div class="card-header">
              <span class="card-title">
                Transaction History
                <span class="badge-pill badge-neutral tabular-nums">${vault.transactions.length}</span>
              </span>
              <button id="btn-add-tx-secondary" class="btn btn-secondary btn-sm">
                + Record Entry
              </button>
            </div>
            <div class="card-body" style="padding: 0;">
              <div id="transactions-table-mount"></div>
            </div>
          </div>
        </div>
      </section>
    </main>
  `;

  // Mount Holdings Table
  const holdingsMount = container.querySelector<HTMLElement>('#holdings-table-mount');
  if (holdingsMount) {
    renderAssetsTable(
      holdingsMount,
      summary,
      currency,
      isMasked,
      (assetId) => openAddTxModal(assetId),
      (assetId, curPrice) => openManualPriceModal(assetId, curPrice)
    );
  }

  // Mount Transactions Table
  const txMount = container.querySelector<HTMLElement>('#transactions-table-mount');
  if (txMount) {
    renderTransactionsTable(
      txMount,
      vault.transactions,
      vault.accounts,
      currency,
      isMasked,
      (id) => store.deleteTransaction(id),
      vault.customAssets
    );
  }

  // Restore scroll positions so horizontal scrolling never snaps back
  if (holdingsScrollLeft > 0) {
    const el = container.querySelector('#holdings-table-mount .table-container');
    if (el) el.scrollLeft = holdingsScrollLeft;
  }
  if (txScrollLeft > 0) {
    const el = container.querySelector('#transactions-table-mount .table-container');
    if (el) el.scrollLeft = txScrollLeft;
  }
  if (prevScrollY > 0 && Math.abs(window.scrollY - prevScrollY) > 5) {
    window.scrollTo({ top: prevScrollY, behavior: 'instant' });
  }

  // Initialize and draw HTML5 Canvas Donut Chart (clean up previous listener first)
  donutChartInstance?.destroy();
  donutChartInstance = null;
  const chartCanvas = container.querySelector<HTMLCanvasElement>('#allocation-chart');
  if (chartCanvas) {
    donutChartInstance = new DonutChart(chartCanvas);
    donutChartInstance.updateData(summary.assets, summary.totalValue, isMasked);
  }

  // Attach control events
  container.querySelector('#btn-toggle-privacy')?.addEventListener('click', () => {
    store.togglePrivacyMask();
  });

  container.querySelector('#btn-toggle-theme')?.addEventListener('click', async () => {
    const curTheme = vault.settings.theme || getStoredTheme();
    const nextTheme = cycleTheme(curTheme);
    await store.updateSettings({ theme: nextTheme });
  });

  container.querySelector('#btn-lock-now')?.addEventListener('click', () => {
    store.lockVault(true);
  });

  container.querySelector('#btn-open-settings')?.addEventListener('click', () => {
    const dialog = document.getElementById('dialog-settings') as HTMLDialogElement;
    if (dialog) {
      (document.getElementById('setting-currency') as HTMLSelectElement).value = vault.settings.currency;
      (document.getElementById('setting-privacy-mode') as HTMLSelectElement).value = vault.settings.privacyMode;
      (document.getElementById('setting-autolock') as HTMLInputElement).value = vault.settings.autoLockMinutes.toString();
      const themeSelect = document.getElementById('setting-theme') as HTMLSelectElement | null;
      if (themeSelect) {
        themeSelect.value = vault.settings.theme || 'system';
      }
      const hideZeroCheckbox = document.getElementById('setting-hide-zero') as HTMLInputElement | null;
      if (hideZeroCheckbox) {
        hideZeroCheckbox.checked = Boolean(vault.settings.hideZeroBalances);
      }
      dialog.showModal();
    }
  });

  container.querySelector('#btn-open-accounts')?.addEventListener('click', () => {
    populateAccountsList();
    (document.getElementById('dialog-accounts') as HTMLDialogElement)?.showModal();
  });

  container.querySelector('#btn-card-add-account')?.addEventListener('click', () => {
    populateAccountsList();
    (document.getElementById('dialog-accounts') as HTMLDialogElement)?.showModal();
  });

  // Dashboard Sync All button
  container.querySelector('#btn-card-sync-accounts')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.setAttribute('disabled', 'true');
    const origHtml = btn.innerHTML;
    btn.innerHTML = '<span class="is-spinning">🔄</span> Syncing...';
    try {
      const res = await store.syncAllAccounts();
      if (res.errors.length > 0) {
        alert(`Synced ${res.totalSynced} accounts with warnings:\n${res.errors.join('\n')}`);
      } else if (res.totalSynced === 0) {
        alert('No on-chain accounts linked. Add a public blockchain address to an account to enable sync.');
      }
    } catch (err) {
      alert(`Sync failed: ${(err as Error).message}`);
    } finally {
      btn.removeAttribute('disabled');
      btn.innerHTML = origHtml;
    }
  });

  // Dashboard individual account sync buttons
  container.querySelectorAll<HTMLButtonElement>('.btn-dash-sync-account').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const accId = btn.dataset.accountId;
      if (!accId) return;
      const origHtml = btn.innerHTML;
      btn.setAttribute('disabled', 'true');
      btn.innerHTML = '<span class="is-spinning">🔄</span>';
      try {
        await store.syncAccount(accId);
      } catch (err) {
        alert(`Sync failed: ${(err as Error).message}`);
        btn.removeAttribute('disabled');
        btn.innerHTML = origHtml;
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-dash-edit-account').forEach((btn) => {
    btn.addEventListener('click', () => {
      const accId = btn.dataset.accountId;
      if (!accId) return;
      openEditAccountModal(accId);
    });
  });

  container.querySelector('#btn-open-backup')?.addEventListener('click', () => {
    (document.getElementById('dialog-backup-restore') as HTMLDialogElement)?.showModal();
  });

  container.querySelector('#btn-open-license')?.addEventListener('click', () => {
    (document.getElementById('dialog-license') as HTMLDialogElement)?.showModal();
  });

  container.querySelector('#btn-add-tx-top')?.addEventListener('click', () => {
    openAddTxModal();
  });

  container.querySelector('#btn-add-tx-secondary')?.addEventListener('click', () => {
    openAddTxModal();
  });
}
