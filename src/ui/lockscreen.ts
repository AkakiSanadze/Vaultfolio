import { store } from '../state/store';
import { cycleTheme, getStoredTheme, applyTheme } from '../core/theme';

export function renderLockscreen(container: HTMLElement): void {
  const state = store.getState();
  const isSetup = !state.hasVault;

  const currentTheme = getStoredTheme();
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
    <div class="lockscreen-wrapper">
      <div class="lockscreen-top-actions">
        <button id="btn-lockscreen-theme" class="btn btn-icon" title="${themeTitle}">
          ${themeIconSvg}
        </button>
      </div>
      <div class="lockscreen-card">
        <div class="lockscreen-logo">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>

        <h1 class="lockscreen-title">${isSetup ? 'Create Master Vault' : 'Vaultfolio Locked'}</h1>
        <p class="lockscreen-desc">
          ${
            isSetup
              ? 'Local-first zero-knowledge encryption with AES-GCM-256 and PBKDF2 (600k SHA-256 iterations). No server or database ever sees your portfolio.'
              : 'Enter your master password to derive the decryption key in memory and unlock your portfolio.'
          }
        </p>

        <div id="lockscreen-error" class="error-banner" style="display: none;"></div>

        <form id="lockscreen-form" class="lockscreen-form">
          <input type="text" name="username" value="master-vault" autocomplete="username" style="display:none;" aria-hidden="true" tabindex="-1" />
          <div class="form-group">
            <label class="form-label" for="vault-password">Master Password</label>
            <input 
              type="password" 
              id="vault-password" 
              class="input-text" 
              placeholder="${isSetup ? 'Choose a strong master password' : 'Enter master password'}" 
              required 
              autocomplete="${isSetup ? 'new-password' : 'current-password'}"
              autofocus
            />
            ${
              isSetup
                ? `
              <div class="strength-meter">
                <div id="strength-bar" class="strength-bar" style="width: 0%; background-color: var(--color-red);"></div>
              </div>
              <span id="strength-text" class="input-help">Use at least 8 characters with numbers and symbols</span>
            `
                : ''
            }
          </div>

          ${
            isSetup
              ? `
          <div class="form-group">
            <label class="form-label" for="vault-password-confirm">Confirm Master Password</label>
            <input 
              type="password" 
              id="vault-password-confirm" 
              class="input-text" 
              placeholder="Re-enter master password" 
              required 
              autocomplete="new-password"
            />
          </div>
          `
              : ''
          }

          <button type="submit" id="btn-submit-lock" class="btn btn-primary" style="width: 100%; margin-top: 8px;">
            ${isSetup ? 'Initialize Encrypted Vault' : 'Unlock Vault'}
          </button>
        </form>

        <div style="display: flex; gap: 12px; margin-top: 8px; font-size: 0.8rem;">
          <button id="btn-open-restore" class="btn btn-secondary btn-sm">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            Restore from .vault file
          </button>
        </div>
      </div>
    </div>
  `;

  // Attach event handlers
  const form = container.querySelector<HTMLFormElement>('#lockscreen-form');
  const passwordInput = container.querySelector<HTMLInputElement>('#vault-password');
  const confirmInput = container.querySelector<HTMLInputElement>('#vault-password-confirm');
  const errorBanner = container.querySelector<HTMLElement>('#lockscreen-error');
  const submitBtn = container.querySelector<HTMLButtonElement>('#btn-submit-lock');
  const restoreBtn = container.querySelector<HTMLButtonElement>('#btn-open-restore');
  const strengthBar = container.querySelector<HTMLElement>('#strength-bar');
  const strengthText = container.querySelector<HTMLElement>('#strength-text');

  if (isSetup && passwordInput && strengthBar && strengthText) {
    passwordInput.addEventListener('input', () => {
      const val = passwordInput.value;
      let score = 0;
      if (val.length >= 8) score++;
      if (val.length >= 12) score++;
      if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score++;
      if (/[0-9]/.test(val)) score++;
      if (/[^A-Za-z0-9]/.test(val)) score++;

      const pct = Math.min(100, (score / 5) * 100);
      strengthBar.style.width = `${pct}%`;

      if (score <= 2) {
        strengthBar.style.backgroundColor = 'var(--color-red)';
        strengthText.textContent = 'Weak password - please make it longer with symbols';
      } else if (score <= 4) {
        strengthBar.style.backgroundColor = 'var(--color-gold)';
        strengthText.textContent = 'Good password';
      } else {
        strengthBar.style.backgroundColor = 'var(--color-green-light)';
        strengthText.textContent = 'Strong master password';
      }
    });
  }

  if (form && passwordInput && submitBtn) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (errorBanner) errorBanner.style.display = 'none';

      const password = passwordInput.value;

      if (isSetup) {
        if (!confirmInput || password !== confirmInput.value) {
          if (errorBanner) {
            errorBanner.textContent = 'Passwords do not match.';
            errorBanner.style.display = 'flex';
          }
          return;
        }

        if (password.length < 8) {
          if (errorBanner) {
            errorBanner.textContent = 'Master password must be at least 8 characters long.';
            errorBanner.style.display = 'flex';
          }
          return;
        }
      }

      // Show loading indicator
      submitBtn.disabled = true;
      submitBtn.textContent = isSetup ? 'Deriving Keys & Encrypting...' : 'Deriving Keys & Decrypting...';

      try {
        if (isSetup) {
          await store.setupNewVault(password);
        } else {
          await store.unlockVault(password);
        }
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = isSetup ? 'Initialize Encrypted Vault' : 'Unlock Vault';
        if (errorBanner) {
          errorBanner.textContent = (err as Error).message || 'Decryption failed.';
          errorBanner.style.display = 'flex';
        }
      }
    });
  }

  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      const restoreModal = document.getElementById('dialog-backup-restore') as HTMLDialogElement;
      if (restoreModal) {
        restoreModal.showModal();
      }
    });
  }

  const themeBtn = container.querySelector('#btn-lockscreen-theme');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const cur = getStoredTheme();
      const next = cycleTheme(cur);
      applyTheme(next);
      renderLockscreen(container);
    });
  }
}
