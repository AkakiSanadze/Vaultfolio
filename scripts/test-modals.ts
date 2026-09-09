import { chromium } from 'playwright';

async function verifyAllModals() {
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

  // 1. Restore modal on lockscreen
  await page.click('#btn-open-restore');
  await page.waitForSelector('#dialog-backup-restore[open]', { state: 'visible' });
  await page.click('#dialog-backup-restore .modal-header [data-close-dialog]');
  await page.waitForSelector('#dialog-backup-restore', { state: 'hidden' });

  // Unlock / initialize vault
  await page.fill('#vault-password', 'TestPass12345678#');
  const confirmInput = await page.$('#vault-password-confirm');
  if (confirmInput) {
    await page.fill('#vault-password-confirm', 'TestPass12345678#');
  }
  await page.click('#btn-submit-lock');
  await page.waitForSelector('.kpi-grid', { state: 'visible', timeout: 15000 });

  // 1. Test adding USDC via custom asset
  await page.click('#btn-add-tx-top');
  await page.waitForSelector('#dialog-add-tx[open]', { state: 'visible' });

  await page.selectOption('#tx-asset', 'custom');
  await page.fill('#tx-custom-asset', 'USDC');
  await page.waitForTimeout(500);

  // User DOES NOT click search result, but directly fills quantity and submits:
  await page.fill('#tx-quantity', '50');
  await page.click('#form-add-tx button[type="submit"]');
  await page.waitForTimeout(2500);

  // 2. Settings modal
  await page.click('#btn-open-settings');
  await page.waitForSelector('#dialog-settings[open]', { state: 'visible' });
  await page.click('#dialog-settings .modal-footer [data-close-dialog]');
  await page.waitForSelector('#dialog-settings', { state: 'hidden' });

  // 3. Add Tx modal
  await page.click('#btn-add-tx-top');
  await page.waitForSelector('#dialog-add-tx[open]', { state: 'visible' });
  await page.click('#dialog-add-tx .modal-footer [data-close-dialog]');
  await page.waitForSelector('#dialog-add-tx', { state: 'hidden' });

  // 4. Backup modal
  await page.click('#btn-open-backup');
  await page.waitForSelector('#dialog-backup-restore[open]', { state: 'visible' });
  await page.click('#dialog-backup-restore .modal-footer [data-close-dialog]');
  await page.waitForSelector('#dialog-backup-restore', { state: 'hidden' });

  // 5. License modal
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

  console.log('Verification completed successfully! Zero errors.');
}

verifyAllModals().catch((err) => {
  console.error('Fatal error during verification:', err);
  process.exit(1);
});
