import { chromium } from 'playwright';

async function verifyAllFeatures() {
  const targetUrl = process.env.TEST_URL || 'http://localhost:4173';
  console.log(`Verifying on ${targetUrl}...`);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const errors: string[] = [];
  const warnings: string[] = [];

  page.on('pageerror', (err) => errors.push(err.message));
  page.on('dialog', async (d) => {
    console.log('ALERT DIALOG DETECTED:', d.message());
    await d.dismiss();
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    } else if (msg.type() === 'warning' || msg.text().includes('[DOM]')) {
      warnings.push(`[${msg.type()}] ${msg.text()}`);
    }
  });

  await page.goto(targetUrl, { waitUntil: 'networkidle' });

  // 1. Unlock or initialize vault
  const pwdInput = await page.$('#vault-password');
  if (!pwdInput) {
    throw new Error('Password input not found on lockscreen');
  }
  await page.fill('#vault-password', 'TestPass12345678#');
  const confirmInput = await page.$('#vault-password-confirm');
  if (confirmInput) {
    await page.fill('#vault-password-confirm', 'TestPass12345678#');
  }
  await page.click('#btn-submit-lock');
  await page.waitForSelector('.kpi-grid', { state: 'visible', timeout: 15000 });
  console.log('✓ Vault unlocked/initialized successfully');

  // 2. Test adding Ethereum (Base)
  await page.click('#btn-add-tx-top');
  await page.waitForSelector('#dialog-add-tx[open]', { state: 'visible' });
  await page.selectOption('#tx-asset', 'ethereum-base');
  await page.fill('#tx-quantity', '2.5');
  await page.click('#form-add-tx button[type="submit"]');
  await page.waitForTimeout(2000);
  console.log('✓ Added Ethereum (Base) transaction');

  // 3. Test adding USDC (Base)
  await page.click('#btn-add-tx-top');
  await page.waitForSelector('#dialog-add-tx[open]', { state: 'visible' });
  await page.selectOption('#tx-asset', 'usd-coin-base');
  await page.fill('#tx-quantity', '500');
  await page.click('#form-add-tx button[type="submit"]');
  await page.waitForTimeout(2000);
  console.log('✓ Added USDC (Base) transaction');

  // Check that holdings table contains BASE badges
  const holdingsHtml = await page.innerHTML('#holdings-table-mount');
  if (!holdingsHtml.includes('badge-network-base')) {
    throw new Error('Holdings table missing badge-network-base for Base assets');
  }
  console.log('✓ Base network badge verified in Holdings table');

  // 4. Test Dual-Layer Persistence (localStorage mirror + auto-recovery)
  const hasMetaMirror = await page.evaluate(() => {
    return Boolean(localStorage.getItem('vaultfolio_meta_mirror'));
  });
  const hasRecordMirror = await page.evaluate(() => {
    return Boolean(localStorage.getItem('vaultfolio_record_mirror'));
  });
  if (!hasMetaMirror || !hasRecordMirror) {
    throw new Error('Dual-layer persistence failed: localStorage mirror not populated');
  }
  console.log('✓ Dual-layer encrypted mirror verified in localStorage');

  // Simulate IndexedDB loss (stores cleared while localStorage mirror remains)
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open('VaultDB');
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction(['vault_meta', 'vault_secure_store'], 'readwrite');
    tx.objectStore('vault_meta').clear();
    tx.objectStore('vault_secure_store').clear();
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
    });
    db.close();
  });

  // Reload page to test automatic auto-recovery from localStorage mirror
  await page.reload({ waitUntil: 'networkidle' });
  const title = await page.innerText('.lockscreen-title');
  console.log('Lockscreen title after reload:', title);
  if (title !== 'Vaultfolio Locked') {
    throw new Error(`Expected lockscreen title "Vaultfolio Locked", got "${title}"`);
  }

  await page.fill('#vault-password', 'TestPass12345678#');
  await page.click('#btn-submit-lock');
  await page.waitForSelector('.kpi-grid', { state: 'visible', timeout: 15000 });
  console.log('✓ Successfully auto-recovered vault from localStorage mirror after IndexedDB deletion!');

  // 5. Test bulk transactions to verify table pagination and layout
  for (let i = 0; i < 26; i++) {
    await page.click('#btn-add-tx-top');
    await page.waitForSelector('#dialog-add-tx[open]', { state: 'visible' });
    await page.selectOption('#tx-asset', 'bitcoin');
    await page.fill('#tx-quantity', '0.01');
    await page.click('#form-add-tx button[type="submit"]');
    await page.waitForTimeout(300);
  }
  console.log('✓ Added bulk transactions for pagination test');

  // Verify pagination controls appear
  await page.waitForSelector('.table-pagination', { state: 'visible' });
  const paginationText = await page.innerText('.table-pagination');
  console.log('Pagination status:', paginationText);
  if (!paginationText.includes('Showing 1–25')) {
    throw new Error('Pagination not working: expected "Showing 1–25"');
  }

  // Click Next page
  await page.click('#btn-tx-next');
  await page.waitForTimeout(500);
  const nextPaginationText = await page.innerText('.table-pagination');
  console.log('Next page status:', nextPaginationText);
  if (!nextPaginationText.includes('Showing 26–')) {
    throw new Error('Pagination next button failed: expected page 2');
  }
  console.log('✓ Pagination next page verified');

  // 6. Test Modals (Settings, Accounts, Backup, License)
  // Settings modal
  await page.click('#btn-open-settings');
  await page.waitForSelector('#dialog-settings[open]', { state: 'visible' });
  await page.click('#dialog-settings .modal-footer [data-close-dialog]');
  await page.waitForSelector('#dialog-settings', { state: 'hidden' });

  // Accounts modal
  await page.click('#btn-open-accounts');
  await page.waitForSelector('#dialog-accounts[open]', { state: 'visible' });
  await page.click('#dialog-accounts .modal-header [data-close-dialog]');
  await page.waitForSelector('#dialog-accounts', { state: 'hidden' });

  // Backup modal
  await page.click('#btn-open-backup');
  await page.waitForSelector('#dialog-backup-restore[open]', { state: 'visible' });
  await page.click('#dialog-backup-restore .modal-footer [data-close-dialog]');
  await page.waitForSelector('#dialog-backup-restore', { state: 'hidden' });

  // License modal
  await page.click('#btn-open-license');
  await page.waitForSelector('#dialog-license[open]', { state: 'visible' });
  await page.click('#dialog-license .modal-header [data-close-dialog]');
  await page.waitForSelector('#dialog-license', { state: 'hidden' });

  await browser.close();

  if (warnings.length > 0) {
    console.warn('Console warnings detected:', warnings);
  }
  if (errors.length > 0) {
    console.error('Console errors detected:', errors);
    process.exit(1);
  }

  console.log('All verifications completed successfully! Zero errors.');
}

verifyAllFeatures().catch((err) => {
  console.error('Fatal error during verification:', err);
  process.exit(1);
});
