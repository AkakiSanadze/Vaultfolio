import { chromium } from 'playwright';

async function main() {
  console.log('Launching Chromium to test https://vaultfolio-beta.vercel.app ...');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const consoleMessages: Array<{ type: string; text: string }> = [];
  const errors: string[] = [];

  page.on('console', (msg) => {
    consoleMessages.push({ type: msg.type(), text: msg.text() });
    console.log(`[BROWSER CONSOLE ${msg.type().toUpperCase()}]:`, msg.text());
  });

  page.on('pageerror', (err) => {
    errors.push(err.message);
    console.error('[BROWSER PAGE ERROR]:', err.message);
  });

  console.log('Navigating to deployed site...');
  const response = await page.goto('https://vaultfolio-beta.vercel.app', { waitUntil: 'networkidle' });
  console.log('Page response status:', response?.status());

  // Wait for lockscreen title
  await page.waitForSelector('.lockscreen-title');
  const title = await page.textContent('.lockscreen-title');
  console.log('Detected Title on page:', title);

  // Test Vault Initialization Flow
  console.log('Entering Master Password...');
  await page.fill('#vault-password', 'MasterPass#2026!Secure');
  await page.fill('#vault-password-confirm', 'MasterPass#2026!Secure');

  console.log('Submitting setup form...');
  await page.click('#btn-submit-lock');

  // Wait for dashboard to unlock and render
  await page.waitForSelector('.kpi-grid', { timeout: 15000 });
  console.log('Dashboard KPI Grid mounted successfully!');

  // Check KPI text
  const totalValue = await page.textContent('.kpi-value');
  console.log('Initial Portfolio Value:', totalValue);

  // Test "+ Add Transaction" Modal
  console.log('Opening Add Transaction modal...');
  await page.click('#btn-add-tx-top');
  await page.waitForSelector('#dialog-add-tx[open]');
  console.log('Modal opened!');

  // Fill in transaction
  await page.fill('#tx-quantity', '0.5');
  await page.fill('#tx-price', '65000');
  await page.fill('#tx-notes', 'Playwright automated test DCA');
  await page.click('#form-add-tx button[type="submit"]');

  // Wait for table to update with Bitcoin
  await page.waitForSelector('tr[data-asset-id="bitcoin"]', { timeout: 5000 });
  console.log('Bitcoin asset row successfully rendered in holdings table!');

  // Test Privacy Mask Toggle
  console.log('Toggling privacy mask...');
  await page.click('#btn-toggle-privacy');
  const maskedVal = await page.textContent('.kpi-value');
  console.log('Masked Portfolio Value:', maskedVal);
  if (!maskedVal?.includes('••••••')) {
    throw new Error('Privacy mask did not display placeholder!');
  }

  // Toggle privacy back
  await page.click('#btn-toggle-privacy');

  // Wait 2 seconds for price background fetch
  await page.waitForTimeout(2000);

  // Filter console messages for real errors (excluding harmless warnings)
  const realErrors = consoleMessages.filter(m => m.type === 'error');

  console.log('\n--- VERIFICATION SUMMARY ---');
  console.log('Page Errors count:', errors.length);
  console.log('Console Errors count:', realErrors.length);

  await browser.close();

  if (errors.length > 0 || realErrors.length > 0) {
    console.error('FAILED: Detected console errors or page errors!');
    process.exit(1);
  }

  console.log('SUCCESS: Deployed app passed all browser checks with ZERO console errors!');
}

main().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
