'use strict';
const assert = require('node:assert/strict');
const { startServer, launchBrowser, blockExternal } = require('./test-helpers.cjs');

(async () => {
  const server = await startServer({ mountPath: '/scenepacks' });
  let browser;
  try {
    browser = await launchBrowser();
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    await blockExternal(context, server.origin);
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const go = path => page.goto(server.baseUrl + '/' + path);
    const click = selector => page.locator(selector).first().click();
    const focused = selector => page.locator(selector).evaluate(el => el === document.activeElement);
    const inView = selector => page.locator(selector).evaluate(el => {
      const { top, bottom } = el.getBoundingClientRect();
      return top < innerHeight && bottom > 0;
    });

    await go('cod.html');
    for (const action of ['[data-cod-preview]', '[data-download-pack]']) {
      await click('.tile[href="#price"]');
      await click('[data-part=price] ' + action);
      await page.locator('dialog[open]').waitFor();
      await page.goBack();
      await page.locator('#sheet').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('dialog[open]').count(), 0, 'Back closes dependent dialogs');
      await page.locator('#codVideo source').waitFor({ state: 'detached' });
    }

    for (const hash of ['#cutscenes', '']) {
      await go('cod.html?game=mw4&scene=18' + hash);
      await page.waitForFunction(() => document.activeElement.id === 'mw4SceneTitle');
      assert(await inView('#mw4Detail'), 'shared scene is on screen');
      assert(await page.evaluate(() => document.querySelector('#mw4Detail').getBoundingClientRect().top >=
        document.querySelector('#gameSwitch').getBoundingClientRect().bottom), 'sticky tabs leave the preview visible');
      assert.match(await page.locator('#mw4Detail').innerText(), /no audio/i);
      await click('#mw4Detail .mw4-download');
      assert.match(await page.locator('#hit').innerText(), /no audio/i);
      await click('#hitNo');
      await page.keyboard.press('Escape');
      assert(await page.locator('#sheet').isVisible());
      assert(await page.locator('#mw4Detail').isHidden());
    }

    await page.evaluate(() => { document.querySelector('#sheet').scrollTop = 10000; });
    await click('#tab-mw2');
    assert(await inView('#mw2Missions .mw4-mission:first-child'));
    await page.setViewportSize({ width: 1440, height: 900 });
    await click('#tab-mw1');
    await click('#mw1Missions [data-scene="0"]');
    const next = '#mw1Detail [data-step="1"]';
    await page.locator(next).focus();
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Enter');
      assert(await focused(next), 'moving detail between rows retains focus');
    }
    await page.keyboard.press('Escape');
    assert(await page.locator('#mw1Detail').isHidden());
    assert(await page.locator('#sheet').isVisible());

    await go('cod.html#price');
    const price = '[data-cod-preview="price-mw4"]';
    assert.doesNotMatch(await page.locator(price).getAttribute('aria-label'), /4K/);
    await click(price);
    const source = await page.locator('#codVideo source').getAttribute('src');
    assert.match(source, /1080p/);
    await click('#codPreviewQuality button:text-is("1080p")');
    const parts = page.locator('#codPreviewParts small');
    assert.match(await parts.first().textContent(), /1\.61 GB/);
    assert.match(await parts.last().textContent(), /1\.46 GB/);
    await click('#codPreviewQuality button:text-is("4K")');
    assert.match(await parts.first().textContent(), /1\.93 GB/);
    assert.equal(await page.locator('#codVideo source').getAttribute('src'), source);
    assert.match(await page.locator('#codPreviewDataNote').textContent(), /1080p/);
    await go('quality.html');
    const guide = await page.locator('main').innerText();
    assert.match(guide, /2560 × 1090/);
    assert.doesNotMatch(guide, /preview plays the size you pick/i);

    await go('six.html');
    await page.evaluate(() => { location.hash = 'preview=s1-e01-p1'; });
    await page.locator('#preview[open]').waitFor();
    await page.goBack();
    await page.locator('#preview').waitFor({ state: 'hidden' });
    await page.locator('#previewVideo source').waitFor({ state: 'detached' });
    await click('[data-preview][data-season="1"][data-episode="1"]');
    await click('[data-preview-ep="2"]');
    await page.goBack();
    await page.waitForURL('**/six.html');
    await page.locator('#preview').waitFor({ state: 'hidden' });
    await page.goForward();
    await page.locator('#preview[open]').waitFor();
    assert.equal(new URL(page.url()).hash, '#preview=s1-e02-p1');
    await click('#previewClose');
    await page.waitForURL('**/six.html');
    await click('[data-preview][data-season="1"][data-episode="1"]');
    await click('[data-preview-ep="2"]');
    await click('#previewDownload');
    assert.match(await page.locator('#hitCover').getAttribute('src'), /s1-e02\.jpg/);
    await page.waitForURL('**/six.html');
    await click('#hitNo');
    await go('six.html#t=60&preview=s1-e05-p2');
    await page.locator('#preview[open]').waitFor();
    assert.equal(new URL(page.url()).hash, '#preview=s1-e05-p2&t=60');
    await page.reload();
    assert.equal(new URL(page.url()).hash, '#preview=s1-e05-p2&t=60');
    await click('#previewDownload');
    assert.match(await page.locator('#hitCover').getAttribute('src'), /s1-e05-part2\.jpg/);
    await page.waitForURL('**/six.html');
    assert.deepEqual(errors, []);
    console.log('PASS: player history, linked scenes, focus, game changes, edition details, guide and SIX links');
  } finally { await browser?.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
