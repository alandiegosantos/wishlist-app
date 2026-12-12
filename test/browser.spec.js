import { test, expect } from '@playwright/test';
import jsQR from 'jsqr';
test('owner, guest and private transfer', async ({
  browser
}) => {
  const origin = process.env.LOCAL_ORIGIN || 'http://localhost:8787';
  const page = async path => {
    const p = await (await browser.newContext()).newPage();
    await p.goto(origin + path);
    await p.locator('flt-semantics-placeholder').evaluate(el => el.click());
    return p;
  };
  const owner = await page('/');
  const click = label => owner.getByRole('button', {
    name: label,
    exact: true
  }).last().click();
  await click('Create list');
  await owner.getByRole('textbox').first().fill('Weekend');
  await click('Create list');
  await click('Share');
  async function decode() {
    const file = owner.waitForEvent('download');
    await click('Download QR');
    const svg = await (await import('node:fs/promises')).readFile(await (await file).path(), 'utf8');
    const pixels = await owner.evaluate(async s => {
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([s], {
        type: 'image/svg+xml'
      }));
      await image.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 500;
      const ctx = c.getContext('2d');
      ctx.drawImage(image, 0, 0, 500, 500);
      return Array.from(ctx.getImageData(0, 0, 500, 500).data);
    }, svg);
    return jsQR(new Uint8ClampedArray(pixels), 500, 500).data;
  }
  const url = await decode();
  const lists = await (await owner.request.get(origin + '/api/lists')).json();
  expect(url).toBe((await (await owner.request.get(origin + '/api/lists/' + lists.lists[0].id + '/share')).json()).url);
  const guest = await page(new URL(url).pathname);
  await expect(guest.getByText('No gifts yet.')).toBeVisible();
  await click('Done');
  await click('Menu');
  await owner.getByText('Owner settings').click();
  await click('Private owner QR');
  await click('Private owner QR');
  const receiver = await page('/transfer' + new URL(await decode()).hash);
  await receiver.getByRole('button', {
    name: 'Confirm owner access'
  }).click();
  await expect(receiver.getByText('Weekend')).toBeVisible();
});
