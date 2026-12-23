(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const world = document.body.dataset.world || 'home';
  const create = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const restoreFocus = element => {
    if (element?.isConnected && element.getClientRects().length && !document.querySelector('dialog[open]')) {
      element.focus({ preventScroll: true });
    }
  };

  // Shared SIX scene links keep their old format. They open that scene's key panel.
  if (world !== 'six' && /^#preview=s[12]-e\d{2}-p[12](?:&|$)/.test(location.hash)) {
    location.replace('six.html' + location.hash);
    return;
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function syncMotion() {
    const enabled = !reducedMotion.matches;
    document.body.dataset.motion = enabled ? 'on' : 'off';
    window.dispatchEvent(new CustomEvent('oceans:motion', { detail: { enabled } }));
  }
  reducedMotion.addEventListener('change', syncMotion);
  syncMotion();

  const downloadDialog = $('hit');
  const downloadGo = $('hitGo');
  let downloadOpener = null;
  let browserNotice = null;
  let browserNoticeOpener = null;
  function mobileInAppBrowser() {
    const ua = navigator.userAgent || '';
    const mobile = /Android|iPhone|iPad|iPod/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) || navigator.userAgentData?.mobile === true;
    if (!mobile) return false;
    // A TikTok referrer alone is not evidence: a visitor may already have
    // opened this page in Safari or Chrome. Use the current browser's signals.
    const app = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|Twitter|LinkedInApp|Line\/|MicroMessenger|Pinterest|Bytedance|ByteLocale|musical_ly|TikTok|\btrill\b|\bGSA\//i.test(ua);
    const androidWebView = /Android/i.test(ua) && /;\s*wv\b|Version\/4\.0.*Chrome\//i.test(ua);
    const iosWebView = /iPhone|iPad|iPod/i.test(ua) && /AppleWebKit/i.test(ua) &&
      /Mobile\//i.test(ua) && !/Safari\/|CriOS\/|FxiOS\/|EdgiOS\/|OPiOS\/|DuckDuckGo\//i.test(ua);
    return app || androidWebView || iosWebView;
  }
  function warnInAppBrowser(opener) {
    if (!mobileInAppBrowser()) return false;
    if (downloadDialog?.open) closeDownload();
    if (!browserNotice) {
      browserNotice = create('dialog', '', 'transfer-dialog browser-notice');
      browserNotice.id = 'browserNotice';
      browserNotice.setAttribute('aria-labelledby', 'browserNoticeTitle');
      browserNotice.setAttribute('aria-describedby', 'browserNoticeReason browserNoticeSteps');
      const close = create('button', 'Close', 'browser-notice-close');
      close.type = 'button';
      close.addEventListener('click', () => browserNotice.close());
      const title = create('h2', 'Open in your browser');
      title.id = 'browserNoticeTitle';
      const reason = create('p', 'You’re using an in-app browser. Downloads can open as full-screen videos instead of saving to your phone.');
      reason.id = 'browserNoticeReason';
      const steps = create('p', '', 'browser-notice-steps');
      steps.id = 'browserNoticeSteps';
      steps.append('To download, use the app’s menu and choose ', create('strong', 'Open in browser'), ', or copy this link and open it in Safari or Chrome.');
      const label = create('label', 'Website link', 'browser-notice-label');
      label.htmlFor = 'browserNoticeUrl';
      const url = create('input', '', 'browser-notice-url');
      url.id = 'browserNoticeUrl';
      url.type = 'text';
      url.readOnly = true;
      url.addEventListener('click', () => url.select());
      const copy = create('button', 'Copy website link', 'transfer-action');
      copy.id = 'browserNoticeCopy';
      copy.type = 'button';
      const status = create('p', '', 'browser-notice-status');
      status.id = 'browserNoticeStatus';
      status.setAttribute('role', 'status');
      copy.addEventListener('click', async () => {
        copy.disabled = true;
        try {
          if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
          await navigator.clipboard.writeText(url.value);
          status.textContent = 'Link copied. Paste it into Safari or Chrome to download.';
        } catch {
          // Some in-app browsers deny clipboard access. Keep the real URL
          // visible and selected, with no false success message.
          status.textContent = 'Touch and hold the link above, choose Copy, then paste it into your browser.';
          if (browserNotice.open) { url.focus({ preventScroll: true }); url.select(); }
        } finally { copy.disabled = false; }
      });
      browserNotice.append(close, title, reason, steps, label, url, copy, status);
      browserNotice.addEventListener('click', closeFromBackdrop);
      browserNotice.addEventListener('close', () => restoreFocus(browserNoticeOpener));
      document.body.append(browserNotice);
    }
    if (!browserNotice.open) browserNoticeOpener = opener || document.activeElement;
    $('browserNoticeUrl').value = location.href;
    $('browserNoticeStatus').textContent = '';
    if (!browserNotice.open) browserNotice.showModal();
    $('browserNoticeCopy').focus({ preventScroll: true });
    return true;
  }
  let actionErrorTimer = 0;
  function showActionError(message) {
    let error = $('archiveActionError');
    if (!error) {
      error = create('p', '', 'action-error');
      error.id = 'archiveActionError';
      error.setAttribute('role', 'alert');
      document.body.append(error);
    }
    // Shown where the visitor is looking, not after the last collection.
    error.textContent = message;
    error.hidden = false;
    clearTimeout(actionErrorTimer);
    actionErrorTimer = setTimeout(() => { error.hidden = true; }, 6000);
  }
  function safeFile(file) {
    if (!file?.url) return false;
    try {
      const url = new URL(file.url);
      return url.protocol === 'https:' && ['github.com', 'release-assets.githubusercontent.com', 'drive.google.com', 'mega.nz'].includes(url.hostname);
    } catch { return false; }
  }
  // What the download panel says: the pack's name, where it comes from above
  // it, and a few tags (resolution, part).
  function downloadDetails(files, label, opener) {
    const firstFile = files.find(safeFile) || files[0];
    const card = opener?.closest?.('.pack-card');
    const cover = card?.querySelector('.pack-cover img');
    const codPack = typeof COD_PACKS !== 'undefined' && COD_PACKS.find(item => item.files.some(file => file.url === firstFile.url));
    if (codPack) {
      const index = codPack.files.findIndex(file => file.url === firstFile.url);
      const onePart = files.length === 1 && codPack.files.length > 1;
      if (codPack.namedFiles && files.length === 1) return {
        title: firstFile.name,
        context: codPack.title + ' · ' + codPack.chapter,
        tags: [resolutionLabel(firstFile.resolution), firstFile.audio === 'No associated audio' ? 'No audio' : ''],
        poster: firstFile.poster || codPack.poster
      };
      const trailer = codPack.group === 'trailers';
      if (codPack.group === 'gameplay') return {
        title: codPack.chapter,
        context: '',
        tags: [resolutionLabel(firstFile.resolution || codPack.resolution), onePart ? `Part ${index + 1}` : ''],
        poster: cover?.getAttribute('src') || codPack.poster
      };
      return {
        title: trailer ? codPack.chapter : codPack.title,
        context: trailer ? codPack.title : codPack.chapter,
        tags: [resolutionLabel(firstFile.resolution || codPack.resolution), onePart ? `Part ${index + 1}` : ''],
        poster: cover?.getAttribute('src') || codPack.poster
      };
    }
    if (typeof EPISODES !== 'undefined') {
      for (const [season, episodes] of Object.entries(EPISODES)) {
        const episode = episodes.find(item => (item.parts || [item]).some(file => file.url === firstFile.url));
        if (!episode) continue;
        const onePart = files.length === 1 && episode.parts;
        return {
          title: episode.title,
          context: `Joe Graves · SIX · S${String(season).padStart(2, '0')} E${String(episode.ep).padStart(2, '0')}`,
          tags: ['1080p', onePart ? `Part ${firstFile.part}` : ''],
          poster: firstFile.thumb || SHOTS[season] + String(episode.ep).padStart(2, '0') + '.jpg'
        };
      }
    }
    return { title: label || firstFile.name || 'Scene pack', context: '', tags: [], poster: cover?.getAttribute('src') };
  }
  // 3840 × 1634 reads as 4K, 2560 × … as 2K and 1920 × … as 1080p.
  const resolutionLabel = value => {
    const width = parseInt(value, 10);
    if (!width) return value;
    return width >= 3800 ? '4K' : width >= 2500 ? '2K' : width >= 1900 ? '1080p' : value;
  };
  // The Payhip product a file belongs to. Trailers and every campaign share one.
  const SHARED_PRODUCT = { campaign: 'trailers', mw4: 'trailers' };
  function productOf(file) {
    const has = list => list?.some(item => item.url === file.url);
    let id = '';
    if (typeof COD_PACKS !== 'undefined') {
      const pack = COD_PACKS.find(item => has(item.files) || Object.values(item.editions || {}).some(edition => has(edition.files)));
      if (pack) id = SHARED_PRODUCT[pack.group] || pack.group;
    }
    if (!id && typeof EPISODES !== 'undefined') {
      const season = Object.keys(EPISODES).find(n => EPISODES[n].some(episode => has(episode.parts || [episode])));
      if (season) id = 'six-s' + season;
    }
    const name = window.PAYHIP_PACKS?.[id];
    return name ? { id, name } : null;
  }
  function closeDownload() {
    if (downloadDialog?.open) downloadDialog.close();
  }
  // The full-screen credit reminder appears once per visit; the download panel
  // carries the same request every time.
  function creditOnce(options) {
    try { if (sessionStorage.getItem('oceansCredited') === 't') return; } catch {}
    if (window.archiveCredit?.show(options)) try { sessionStorage.setItem('oceansCredited', 't'); } catch {}
  }
  // The panel's button is a link to Payhip; the click is counted per product.
  function openPayhip() {
    const opener = downloadOpener;
    const title = [$('hitT').textContent, $('hitS').textContent].filter(Boolean).join(' · ');
    const poster = $('hitCover').getAttribute('src') || '';
    window.oceansCount?.(downloadGo.href, downloadGo.dataset.product);
    closeDownload();
    creditOnce({ opener, title, poster });
  }
  function askFiles(files, label, opener) {
    const file = files?.find(safeFile);
    const product = file && productOf(file);
    if (!product || !downloadDialog) { showActionError('This pack is unavailable. Choose another pack or try again later.'); return; }
    if (warnInAppBrowser(opener)) return;
    if (!downloadDialog.open) downloadOpener = opener || document.activeElement;
    const details = downloadDetails(files, label, opener);
    $('hitT').textContent = details.title;
    $('hitS').textContent = details.context;
    const tags = details.tags.filter(Boolean);
    $('hitMeta').replaceChildren(...tags.map(tag => create('li', tag)));
    $('hitMeta').hidden = !tags.length;
    $('hitProduct').textContent = product.name;
    $('hitCover').hidden = !details.poster;
    if (details.poster) $('hitCover').src = details.poster;
    else $('hitCover').removeAttribute('src');
    downloadGo.dataset.product = product.name;
    downloadGo.setAttribute('aria-label', `Get my free key: opens the Payhip store in a new tab. Open Scenepacks there and order ${product.name}`);
    $('hitKey').href = 'unlock.html?pack=' + product.id;
    if (!downloadDialog.open) downloadDialog.showModal();
    downloadGo.focus({ preventScroll: true });
  }
  const askFile = (file, label, opener) => askFiles([file], label, opener);
  window.archive = Object.assign(window.archive || {}, { closeDownload, askFile });
  $('hitNo')?.addEventListener('click', closeDownload);
  downloadGo?.addEventListener('click', openPayhip);
  downloadDialog?.addEventListener('close', () => {
    if (downloadDialog.open) return;
    restoreFocus(downloadOpener);
  });
  function closeFromBackdrop(event) {
    const dialog = event.currentTarget;
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  }
  downloadDialog?.addEventListener('click', closeFromBackdrop);
  // Videos play on the unlock page, so Watch and Download both lead to the key.
  document.querySelectorAll('[data-download-pack], [data-watch-pack]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    const pack = typeof COD_PACKS !== 'undefined' && COD_PACKS.find(item => item.id === (button.dataset.downloadPack || button.dataset.watchPack));
    if (!pack) { showActionError('This pack is unavailable. Reload this page and try again.'); return; }
    askFiles(pack.files, pack.title + ' / ' + pack.chapter, button);
  }));
  function askEpisode(season, number, part, opener) {
    const episode = typeof EPISODES !== 'undefined' && EPISODES[season]?.find(item => item.ep === number);
    const files = episode && (episode.parts || [episode]).filter(file => !part || (file.part || 1) === part);
    if (!files?.length) { showActionError('This scene pack is unavailable. Reload this page and try again.'); return; }
    askFiles(files, `Joe Graves scenes / SIX / Season ${String(season).padStart(2, '0')} / Episode ${String(number).padStart(2, '0')} / ${episode.title}`, opener);
  }
  document.querySelectorAll('[data-download-episode], [data-watch-episode]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    askEpisode(Number(button.dataset.season), Number(button.dataset.downloadEpisode || button.dataset.watchEpisode), 0, button);
  }));
  function openSceneLink() {
    const link = /^s([12])-e(\d{2})-p([12])$/.exec(new URLSearchParams(location.hash.slice(1)).get('preview') || '');
    if (world !== 'six' || !link) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    const [season, number, part] = link.slice(1).map(Number);
    askEpisode(season, number, part, document.querySelector(`[data-watch-episode="${number}"][data-season="${season}"]`));
  }
  addEventListener('hashchange', openSceneLink);
  openSceneLink();
  addEventListener('oceans:viewchange', () => {
    if (downloadDialog?.open) closeDownload();
    if (browserNotice?.open) browserNotice.close();
    window.archiveCredit?.close();
  });
})();
