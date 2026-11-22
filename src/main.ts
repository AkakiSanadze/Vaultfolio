import { initTheme } from './core/theme';
initTheme();

import './styles/main.css';
import './styles/components.css';

import { store, AppState } from './state/store';
import { renderLockscreen } from './ui/lockscreen';
import { renderDashboard } from './ui/dashboard';
import { setupModals } from './ui/modals';
import { resetAssetsTableState } from './ui/assetsTable';
import { resetTransactionsTableState } from './ui/transactionsTable';

const app = document.getElementById('app');

if (!app) {
  throw new Error('Root app element #app not found.');
}

setupModals();

// Reactive render cycle
let previousUnlockedState: boolean | null = null;
let previousHasVaultState: boolean | null = null;

store.subscribe((state: AppState) => {
  if (!state.isInitialized) {
    return;
  }

  if (!state.isUnlocked) {
    if (previousUnlockedState !== false || previousHasVaultState !== state.hasVault) {
      previousUnlockedState = false;
      previousHasVaultState = state.hasVault;
      resetAssetsTableState();
      resetTransactionsTableState();
      renderLockscreen(app);
    }
  } else {
    previousUnlockedState = true;
    previousHasVaultState = state.hasVault;
    renderDashboard(app, state);
  }
});

// Initialize database check
store.init().catch((err) => {
  console.error('Failed to initialize store:', err);
});
