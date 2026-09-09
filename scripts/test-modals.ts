import { chromium } from 'playwright';

async function testModals() {
  console.log('Testing modal dialog buttons in Chromium...');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  // Test local preview or build
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' }).catch(() => null);

  // If local server is not running, let's start vite preview or test against file/dist
  await browser.close();
  console.log('Test helper ready.');
}

testModals();
