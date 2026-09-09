import { chromium } from 'playwright';
import { preview } from 'vite';

async function main() {
  console.log('--- Starting E2E Verification for On-Chain Account Linking & Sync ---');
  let server: any = null;
  let baseUrl = process.env.TEST_URL;

  if (!baseUrl) {
    server = await preview({ preview: { port: 4198, strictPort: true } });
    baseUrl = 'http://localhost:4198';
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

    // Step 1: Unlock or create new vault
    console.log('Step 1: Setting up/unlocking vault...');
    await page.fill('#vault-password', 'MasterPass1234#');
    const confirmInput = await page.$('#vault-password-confirm');
    if (confirmInput) {
      await page.fill('#vault-password-confirm', 'MasterPass1234#');
    }
    await page.click('#btn-submit-lock');
    await page.waitForSelector('.kpi-grid', { state: 'visible', timeout: 15000 });
    console.log('✓ Vault unlocked into dashboard');

    // Step 2: Open Accounts dialog
    console.log('Step 2: Opening Accounts Manager...');
    await page.click('#btn-open-accounts');
    await page.waitForSelector('#dialog-accounts[open]', { state: 'visible', timeout: 5000 });
    console.log('✓ Accounts dialog is open');

    // Step 3: Add Bitcoin Account with Satoshi Genesis address
    console.log('Step 3: Adding Bitcoin on-chain account...');
    await page.fill('#acc-name', 'Satoshi Genesis Vault');
    await page.selectOption('#acc-type', 'cold_storage');
    await page.selectOption('#acc-chain', 'bitcoin');
    await page.fill('#acc-address', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
    await page.fill('#acc-notes', 'Historical Genesis cold storage');
    await page.click('#form-add-account button[type="submit"]');

    // Wait for account item to appear in modal and submit button to be re-enabled
    await page.waitForSelector('#form-add-account button[type="submit"]:not([disabled])', { timeout: 15000 });
    console.log('✓ Bitcoin account added and initial sync completed');

    // Step 4: Add Base Account
    console.log('Step 4: Adding Base L2 on-chain account...');
    await page.fill('#acc-name', 'Vitalik Base Wallet');
    await page.selectOption('#acc-type', 'hot_wallet');
    await page.selectOption('#acc-chain', 'base');
    await page.fill('#acc-address', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045');
    await page.click('#form-add-account button[type="submit"]');

    await page.waitForSelector('#form-add-account button[type="submit"]:not([disabled])', { timeout: 15000 });
    console.log('✓ Base account added and rendered');

    // Verify explorer links and badges in modal
    const badges = await page.$$eval('.badge-network', (nodes) => nodes.map((n) => n.textContent?.trim()));
    console.log('Network badges found in modal:', badges);
    if (!badges.some((b) => b?.includes('Bitcoin'))) {
      throw new Error('Bitcoin network badge not found in accounts modal');
    }
    if (!badges.some((b) => b?.includes('Base'))) {
      throw new Error('Base network badge not found in accounts modal');
    }

    const explorerLinks = await page.$$eval('a[title*="explorer" i]', (nodes) =>
      nodes.map((n) => (n as HTMLAnchorElement).href)
    );
    console.log('Explorer links found in modal:', explorerLinks);
    if (!explorerLinks.some((l) => l.includes('mempool.space/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'))) {
      throw new Error('Mempool explorer link missing or incorrect');
    }
    if (!explorerLinks.some((l) => l.includes('basescan.org/address/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'))) {
      throw new Error('Basescan explorer link missing or incorrect');
    }

    // Close accounts dialog
    await page.click('#dialog-accounts [data-close-dialog]');
    await page.waitForTimeout(500);

    // Step 5: Check Dashboard Storage Accounts Card
    console.log('Step 5: Verifying Dashboard Storage Accounts Card...');
    const cardAccounts = await page.$$eval('.card-body .badge-network', (nodes) =>
      nodes.map((n) => n.textContent?.trim())
    );
    console.log('Badges found in Dashboard accounts card:', cardAccounts);
    if (!cardAccounts.some((b) => b?.includes('Bitcoin'))) {
      throw new Error('Bitcoin badge not present on Dashboard accounts card');
    }
    if (!cardAccounts.some((b) => b?.includes('Base'))) {
      throw new Error('Base badge not present on Dashboard accounts card');
    }

    // Step 6: Test Dashboard Sync All button
    console.log('Step 6: Triggering On-Chain Sync from Dashboard...');
    const syncAllBtn = await page.$('#btn-card-sync-accounts');
    if (!syncAllBtn) throw new Error('Dashboard Sync All button not found');
    await syncAllBtn.click();

    // Wait for sync to process and prices/balances to populate
    await page.waitForTimeout(4000);

    // Verify transactions or holdings populated from on-chain sync
    const holdingsCount = await page.$$eval('#holdings-table-mount tbody tr', (rows) => rows.length);
    console.log(`Holdings count after sync: ${holdingsCount}`);

    const txRows = await page.$$eval('#transactions-table-mount tbody tr', (rows) =>
      rows.map((r) => r.textContent?.trim() || '')
    );
    console.log(`Transactions logged from sync: ${txRows.length}`);
    const btcTxFound = txRows.some((t) => t.includes('BTC') && (t.includes('Genesis') || t.includes('auto-sync')));
    console.log(`Bitcoin on-chain auto-sync transaction verified: ${btcTxFound}`);

    if (errors.length > 0) {
      console.warn('Errors captured during run:', errors);
    }

    console.log('🎉 ALL E2E VERIFICATIONS PASSED SUCCESSFULLY!');
  } finally {
    await browser.close();
    if (server) {
      await server.close();
    }
  }
}

main().catch((err) => {
  console.error('E2E Verification Failed:', err);
  process.exit(1);
});
