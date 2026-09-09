import { chromium } from 'playwright';

async function verifyAllModals() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('https://vaultfolio-beta.vercel.app', { waitUntil: 'networkidle' });

  // 1. Restore modal
  await page.click('#btn-open-restore');
  await page.waitForSelector('#dialog-backup-restore[open]', { state: 'visible' });
  await page.click('#dialog-backup-restore .modal-header [data-close-dialog]');
  await page.waitForSelector('#dialog-backup-restore', { state: 'hidden' });

  // Unlock
  await page.fill('#vault-password', 'TestPass12345678#');
  await page.fill('#vault-password-confirm', 'TestPass12345678#');
  await page.click('#btn-submit-lock');
  await page.waitForSelector('.kpi-grid', { state: 'visible', timeout: 15000 });

  // 2. Add Tx modal
  await page.click('#btn-add-tx-top');
  await page.waitForSelector('#dialog-add-tx[open]', { state: 'visible' });
  await page.click('#dialog-add-tx .modal-footer [data-close-dialog]');
  await page.waitForSelector('#dialog-add-tx', { state: 'hidden' });

  await browser.close();
  if (errors.length > 0) process.exit(1);
}

verifyAllModals();
