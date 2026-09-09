import { chromium } from 'playwright';
import { preview } from 'vite';

async function main() {
  console.log('--- Starting E2E Verification for Themes and Demo Data ---');
  let server: any = null;
  let baseUrl = process.env.TEST_URL;

  if (!baseUrl) {
    server = await preview({ preview: { port: 4199, strictPort: true } });
    baseUrl = 'http://localhost:4199';
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const errors: string[] = [];
  page.on('pageerror', (err) => {
    console.error('Page error:', err.message);
    errors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.error('Console error:', msg.text());
      errors.push(msg.text());
    }
  });

  page.on('dialog', async (dialog) => {
    console.log(`[Dialog Prompt] ${dialog.type()}: "${dialog.message()}" -> Accepting`);
    await dialog.accept();
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    // Step 1: Verify Theme toggle on lockscreen
    console.log('Step 1: Testing Theme toggle on Lockscreen...');
    const lockThemeBtn = await page.$('#btn-lockscreen-theme');
    if (!lockThemeBtn) throw new Error('Lockscreen theme toggle button not found');

    let initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    console.log(`Initial theme: ${initialTheme}`);

    await lockThemeBtn.click();
    let themeAfterClick1 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    console.log(`Theme after click 1: ${themeAfterClick1}`);
    if (themeAfterClick1 === initialTheme) throw new Error('Theme did not change on lockscreen');

    // Step 2: Unlock / Initialize Vault
    console.log('Step 2: Initializing/Unlocking Vault...');
    await page.fill('#vault-password', 'MasterPass1234#');
    const confirmInput = await page.$('#vault-password-confirm');
    if (confirmInput) {
      await page.fill('#vault-password-confirm', 'MasterPass1234#');
    }
    await page.click('#btn-submit-lock');
    await page.waitForSelector('.kpi-grid', { state: 'visible', timeout: 15000 });
    console.log('✓ Vault unlocked into dashboard');

    // Step 3: Test Theme toggle in Dashboard Header
    console.log('Step 3: Testing Header Theme toggle...');
    const headerThemeBtn = await page.$('#btn-toggle-theme');
    if (!headerThemeBtn) throw new Error('Dashboard header theme toggle button not found');

    // Toggle theme to light
    await page.evaluate(() => {
      const btn = document.getElementById('btn-toggle-theme') as HTMLButtonElement;
      btn?.click();
    });
    await page.waitForTimeout(300);

    const themeDash1 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    console.log(`Dashboard theme after toggle: ${themeDash1}`);

    // Step 4: Test Settings Modal Theme Selector
    console.log('Step 4: Testing Settings Modal Theme Selector...');
    await page.click('#btn-open-settings');
    await page.waitForSelector('#dialog-settings[open]', { state: 'visible' });

    const themeSelect = await page.$('#setting-theme');
    if (!themeSelect) throw new Error('#setting-theme select element not found in settings');

    await page.selectOption('#setting-theme', 'dark');
    await page.click('#form-settings button[type="submit"]');
    await page.waitForTimeout(300);

    const appliedDark = await page.evaluate(() => document.documentElement.getAttribute('data-theme-applied'));
    if (appliedDark !== 'dark') throw new Error(`Expected dark applied theme, got ${appliedDark}`);
    console.log('✓ Settings modal saved dark theme successfully');

    // Step 5: Test Demo Portfolio Loading from Settings Modal
    console.log('Step 5: Testing Demo Portfolio loading from Settings...');
    await page.click('#btn-open-settings');
    await page.waitForSelector('#dialog-settings[open]', { state: 'visible' });

    const loadDemoBtn = await page.$('#btn-load-demo-data');
    if (!loadDemoBtn) throw new Error('#btn-load-demo-data not found in settings');

    await loadDemoBtn.click();
    await page.waitForTimeout(1000);

    // Verify assets table now has rows
    const assetRowsCount = await page.evaluate(() => document.querySelectorAll('#holdings-table-mount tbody tr').length);
    console.log(`Loaded demo assets rows count: ${assetRowsCount}`);
    if (assetRowsCount < 5) throw new Error(`Expected >= 5 assets, found ${assetRowsCount}`);

    // Verify Base network badges exist
    const baseBadges = await page.evaluate(() => document.querySelectorAll('.badge-network-base').length);
    console.log(`Found Base network badges: ${baseBadges}`);
    if (baseBadges < 2) throw new Error('Expected at least 2 Base badges in holdings/transactions');

    // Verify transactions table has rows
    const txRowsCount = await page.evaluate(() => document.querySelectorAll('#transactions-table-mount tbody tr').length);
    console.log(`Loaded demo transactions count: ${txRowsCount}`);
    if (txRowsCount < 10) throw new Error(`Expected >= 10 transactions, found ${txRowsCount}`);

    // Step 6: Test Clear All Transactions
    console.log('Step 6: Testing Clear All Transactions...');
    await page.click('#btn-open-settings');
    await page.waitForSelector('#dialog-settings[open]', { state: 'visible' });

    const clearTxBtn = await page.$('#btn-clear-transactions');
    if (!clearTxBtn) throw new Error('#btn-clear-transactions not found');

    await clearTxBtn.click();
    await page.waitForTimeout(1000);

    // Verify empty state is now displayed with the demo button
    const emptyDemoBtn = await page.$('#btn-empty-load-demo');
    if (!emptyDemoBtn) throw new Error('Empty state #btn-empty-load-demo not found after clearing transactions');
    console.log('✓ Successfully cleared transactions; empty state displayed');

    // Step 7: Test Load Demo Portfolio directly from Empty State
    console.log('Step 7: Testing Load Demo Portfolio directly from Empty State...');
    await emptyDemoBtn.click();
    await page.waitForTimeout(1000);

    const reloadedAssetCount = await page.evaluate(() => document.querySelectorAll('#holdings-table-mount tbody tr').length);
    console.log(`Reloaded assets count: ${reloadedAssetCount}`);
    if (reloadedAssetCount < 5) throw new Error('Failed to reload demo data from empty state');
    console.log('✓ Empty state demo portfolio loading succeeded!');

    // Step 8: Switch back to light theme and verify contrast
    await page.click('#btn-open-settings');
    await page.waitForSelector('#dialog-settings[open]', { state: 'visible' });
    await page.selectOption('#setting-theme', 'light');
    await page.click('#form-settings button[type="submit"]');
    await page.waitForTimeout(500);

    const isLight = await page.evaluate(() => document.documentElement.getAttribute('data-theme-applied') === 'light');
    if (!isLight) throw new Error('Failed to apply light theme');
    console.log('✓ Light theme applied cleanly with all demo data rendered');

    if (errors.length > 0) {
      throw new Error(`Errors encountered during test: ${JSON.stringify(errors)}`);
    }

    console.log('====================================================');
    console.log('🎉 ALL THEME & DEMO TESTS PASSED SUCCESSFULLY! 🎉');
    console.log('====================================================');
  } finally {
    await browser.close();
    server?.httpServer?.close();
  }
}

main().catch((err) => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
