import './styles/main.css';
import './styles/components.css';

import { store, AppState } from './state/store';
import { renderLockscreen } from './ui/lockscreen';
import { renderDashboard } from './ui/dashboard';
import { setupModals } from './ui/modals';

const app = document.getElementById('app');

if (!app) {
  throw new Error('Root app element #app not found.');
}

setupModals();

// Reactive render cycle
let previousUnlockedState: boolean | null = null;

store.subscribe((state: AppState) => {
  if (!state.isUnlocked) {
    if (previousUnlockedState !== false) {
      previousUnlockedState = false;
      renderLockscreen(app);
    }
  } else {
    previousUnlockedState = true;
    renderDashboard(app, state);
  }
});

// Initialize database check
store.init().catch((err) => {
  console.error('Failed to initialize store:', err);
});
