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

  // Scene links retain the original SIX player and its timestamp format.
  if (world !== 'six' && /^#preview=s[12]-e\d{2}-p[12](?:&|$)/.test(location.hash)) {
    location.replace('six.html' + location.hash);
    return;
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const previewDialogs = [...document.querySelectorAll('#preview, #codPreview')];
  function syncMotion() {
    const enabled = !reducedMotion.matches;
    const previewOpen = previewDialogs.some(dialog => dialog.open);
    document.body.dataset.motion = enabled ? 'on' : 'off';
    document.body.classList.toggle('preview-open', previewOpen);
    window.dispatchEvent(new CustomEvent('oceans:motion', { detail: { enabled: enabled && !previewOpen } }));
  }
  reducedMotion.addEventListener('change', syncMotion);
  previewDialogs.forEach(dialog => {
    new MutationObserver(syncMotion).observe(dialog, { attributes: true, attributeFilter: ['open'] });
    dialog.addEventListener('close', syncMotion);
  });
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
    // Open the collection, rather than immediately reopening a shared preview.
    const url = new URL(location.href);
    if (url.hash.startsWith('#preview=')) url.hash = '';
    $('browserNoticeUrl').value = url.href;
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
  // Optional previewUrl files can be hosted locally or on the same trusted
  // providers as downloads. An invalid optional URL falls back to the original.
  function previewSource(file) {
    if (!file) return null;
    if (typeof file.previewUrl === 'string') {
      try {
        const url = new URL(file.previewUrl, location.href);
        if ((url.origin === location.origin && /^https?:$/.test(url.protocol)) || (url.protocol === 'https:' && ['github.com', 'release-assets.githubusercontent.com'].includes(url.hostname))) return url.href;
      } catch { /* Use the original file below. */ }
    }
    return safeFile(file) ? file.url : null;
  }
  function previewDataNotice(file, fallbackSize, streamQuality) {
    const source = previewSource(file);
    const separate = source && source !== file.url;
    const size = separate ? file.previewSize : file.size || fallbackSize;
    const description = streamQuality ? `Preview streams the ${streamQuality} file` : 'Preview streams the original download file';
    return (separate ? 'Preview file' : description) +
      (size ? ': ' + size + '.' : '.') + ' Playing uses data; seeking may load additional data.';
  }
  function attachPreviewTracks(video, file) {
    if (!Array.isArray(file?.captions)) return;
    file.captions.forEach(caption => {
      if (!caption || typeof caption.src !== 'string' || !/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i.test(caption.srclang || '')) return;
      try {
        const url = new URL(caption.src, location.href);
        // Same-origin VTT avoids external tracking and cross-origin track failures.
        if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
        const track = create('track');
        track.kind = 'captions';
        track.src = url.href;
        track.srclang = caption.srclang;
        track.label = caption.label || caption.srclang;
        track.default = caption.default === true;
        video.append(track);
      } catch { /* Ignore malformed optional captions. */ }
    });
  }
  function partChoiceIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('aria-hidden', 'true');
    const circle = document.createElementNS(svg.namespaceURI, 'circle');
    circle.setAttribute('cx', '10'); circle.setAttribute('cy', '10'); circle.setAttribute('r', '7.5');
    const check = document.createElementNS(svg.namespaceURI, 'path');
    check.setAttribute('d', 'm6.5 10 2.3 2.3 4.8-4.8');
    check.setAttribute('stroke-linecap', 'round'); check.setAttribute('stroke-linejoin', 'round');
    svg.append(circle, check);
    return svg;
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
    downloadGo.setAttribute('aria-label', `Get my free key: opens the Payhip store in a new tab. Look for ${product.name}`);
    $('hitKey').href = 'unlock.html?pack=' + product.id;
    if (!downloadDialog.open) downloadDialog.showModal();
    downloadGo.focus({ preventScroll: true });
  }
  const askFile = (file, label, opener) => askFiles([file], label, opener);
  window.archive = Object.assign(window.archive || {}, { closeDownload, askFile, previewSource, previewDataNotice, attachPreviewTracks });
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
  document.querySelectorAll('[data-download-pack]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    const pack = typeof COD_PACKS !== 'undefined' && COD_PACKS.find(item => item.id === button.dataset.downloadPack);
    if (!pack) { showActionError('This pack is unavailable. Reload this page and try again.'); return; }
    askFiles(pack.files, pack.title + ' / ' + pack.chapter, button);
  }));
  document.querySelectorAll('[data-download-episode]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    const season = Number(button.dataset.season);
    const episode = typeof EPISODES !== 'undefined' && EPISODES[season]?.find(item => item.ep === Number(button.dataset.downloadEpisode));
    if (!episode) { showActionError('This scene pack is unavailable. Reload this page and try again.'); return; }
    askFiles(episode.parts || [episode], `Joe Graves scenes / SIX / Season ${String(season).padStart(2, '0')} / Episode ${String(episode.ep).padStart(2, '0')} / ${episode.title}`, button);
  }));
  document.querySelectorAll('[data-preview]').forEach(button => button.addEventListener('click', () => {
    if (typeof window.archive.openPreview !== 'function') {
      showActionError('The preview player could not load. Reload this page, or download the original file.');
      return;
    }
    window.archive.openPreview(Number(button.dataset.season), Number(button.dataset.episode), 1, button);
  }));

  const dialog = $('codPreview');
  const video = $('codVideo');
  if (world !== 'cod' || !dialog || !video) return;
  let pack = null;
  let stream = null;
  let previewRow = null;
  let part = 0;
  let previewOpener = null;
  let loadId = 0;
  let loadTimer = null;
  const PREVIEW_QUALITIES = ['4K', '2K', '1080p'];
  const qualityOf = value => {
    const width = parseInt(value, 10) || 0;
    return width >= 3800 ? '4K' : width >= 2500 ? '2K' : width ? '1080p' : '';
  };
  // The versions of the opened pack, as its row lists them: { '4K': id, … }.
  function rowVersions() {
    try { return JSON.parse(previewRow?.dataset.versions || '{}'); } catch { return {}; }
  }
  const packOf = id => typeof COD_PACKS !== 'undefined' && COD_PACKS.find(item => item.id === id) || null;
  // The preview plays the lightest version with the same files, whatever
  // quality is chosen for the download: it starts sooner and uses less data.
  function lightest(selected) {
    const ids = rowVersions();
    for (const quality of [...PREVIEW_QUALITIES].reverse()) {
      const candidate = packOf(ids[quality]);
      if (candidate && candidate.files.length === selected.files.length && candidate.files.every(file => file.direct !== false && safeFile(file))) return candidate;
    }
    return selected;
  }
  function codStatus(message) {
    $('codPreviewState').textContent = message;
    $('codPreviewState').hidden = !message;
  }
  function codFailed(id) {
    if (id !== loadId || !dialog.open) return;
    clearTimeout(loadTimer);
    codStatus('');
    $('codPreviewError').hidden = false;
  }
  $('codPreviewError').setAttribute('role', 'alert');
  // Everything the side panel says about the chosen version and part.
  function describe() {
    const selectedFile = pack.files[part];
    // Whose pack, large, with its game above it: "Modern Warfare II" / "John Price".
    const [trailerNo, trailerName] = pack.chapter.split(' — ');
    const heading = pack.namedFiles ? [pack.title, selectedFile.name]
      : pack.group === 'trailers' ? [`${pack.title} · ${trailerNo}`, trailerName || trailerNo]
      : [pack.chapter, pack.title];
    // The name, with its game beside it: "Gaz  Modern Warfare".
    // Gameplay packs show only the video's own name.
    // Side panel: the name large, its game under it, then length, size and quality.
    $('codPreviewTitle').textContent = pack.group === 'gameplay' ? pack.chapter : heading[1];
    $('codPreviewGame').textContent = 'Call of Duty' + (pack.group === 'gameplay' ? ' · ' + pack.title : ' · ' + heading[0]);
    $('codPreviewLabel').textContent = pack.group === 'trailers' ? 'Trailer preview' : 'Scene preview';
    const run = selectedFile.run || pack.meta.split(' · ')[0];
    const size = selectedFile.size || pack.meta.split(' · ')[1] || '';
    const quality = qualityOf(selectedFile.resolution || pack.resolution);
    $('codSpecRun').textContent = run;
    $('codSpecSize').textContent = size;
    $('codSpecQuality').textContent = quality || '—';
    $('codPreviewMeta').textContent = (pack.files.length > 1 && !pack.namedFiles ? `Part ${part + 1} · ` : '') + run;
    // The button names what it saves: "Download 4K · 1.94 GB".
    const what = pack.files.length > 1 ? (pack.namedFiles ? 'Download this scene' : `Download part ${part + 1}`) : 'Download' + (quality ? ' ' + quality : ' this file');
    $('codPreviewDownloadLabel').textContent = what + (size ? ' · ' + size : '');
    const streamPack = stream?.files[part] ? stream : pack;
    const streamFile = streamPack.files[part];
    $('codPreviewDataNote').textContent = previewDataNotice(streamFile,
      streamPack.files.length === 1 ? streamPack.meta.split(' · ')[1] : '',
      qualityOf(streamFile.resolution || streamPack.resolution));
    video.setAttribute('aria-label', `${pack.title}, ${pack.chapter}${pack.files.length > 1 ? ', part ' + (part + 1) : ''}${pack.group === 'trailers' ? '' : ' scene pack'}`);
    // The quality to download, changed here as on the pack's own row.
    const group = $('codPreviewQuality');
    if (!group) return;
    const ids = rowVersions();
    const offered = PREVIEW_QUALITIES.filter(quality => packOf(ids[quality]));
    const hadFocus = group.contains(document.activeElement);
    group.hidden = offered.length < 2;
    group.replaceChildren(...(group.hidden ? [] : offered.map(quality => {
      const button = create('button', quality);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(ids[quality] === pack.id));
      button.addEventListener('click', () => {
        const chosen = packOf(ids[quality]);
        if (!chosen || chosen === pack) return;
        // The row keeps the same choice, so its Download agrees with this one.
        previewRow?.querySelector(`.seg [data-q="${quality}"]`)?.click();
        pack = chosen;
        if (part >= pack.files.length) { loadPart(0); return; }
        describe();
        renderParts();
      });
      return button;
    })));
    if (hadFocus) group.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  function renderParts() {
    const restorePartFocus = $('codPreviewParts').contains(document.activeElement);
    $('codPreviewParts').hidden = pack.files.length === 1;
    $('codPreviewParts').replaceChildren();
    if (pack.namedFiles) {
      const label = create('label', 'Choose a scene', 'mw4-scene-select');
      const select = create('select');
      pack.files.forEach((file, fileIndex) => {
        const option = create('option', file.name);
        option.value = String(fileIndex);
        option.selected = fileIndex === part;
        select.append(option);
      });
      select.addEventListener('change', () => loadPart(Number(select.value)));
      label.append(select);
      $('codPreviewParts').append(label);
    } else pack.files.forEach((file, fileIndex) => {
      // One card per part: a still, its name, length and size; the open one says Playing.
      const button = create('button', '', 'cp-part');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(fileIndex === part));
      const still = create('img');
      still.src = file.thumb || pack.poster; still.alt = ''; still.loading = 'lazy';
      const text = create('span');
      text.append(create('strong', 'Part ' + (fileIndex + 1)), create('small', [file.run, file.size].filter(Boolean).join(' · ')));
      button.append(still, text);
      if (fileIndex === part) button.append(create('span', 'Playing', 'cp-now'));
      button.addEventListener('click', () => loadPart(fileIndex));
      $('codPreviewParts').append(button);
    });
    if (restorePartFocus) $('codPreviewParts').querySelector('select, [aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  function loadPart(index) {
    if (!pack?.files[index]) return;
    part = index;
    const id = ++loadId;
    clearTimeout(loadTimer);
    video.pause();
    video.removeAttribute('src');
    video.replaceChildren();
    video.preload = 'metadata';
    $('codPreviewError').hidden = true;
    const selectedFile = pack.files[index];
    const streamFile = stream?.files[index] || selectedFile;
    describe();
    renderParts();
    video.poster = selectedFile.thumb || pack.poster;
    window.archiveMotion?.sceneChange(dialog);
    const sourceUrl = previewSource(streamFile);
    if (!sourceUrl || streamFile.direct === false && sourceUrl === streamFile.url) { codFailed(id); return; }
    codStatus('Loading preview…');
    const source = create('source');
    source.src = sourceUrl;
    source.type = 'video/mp4';
    source.addEventListener('error', () => codFailed(id));
    video.append(source);
    attachPreviewTracks(video, streamFile);
    video.load();
    loadTimer = setTimeout(() => {
      if (id === loadId && dialog.open && video.readyState < 3 && $('codPreviewError').hidden) codStatus('Still loading. Large preview files may take longer.');
    }, 15000);
    const play = video.play();
    if (play) play.catch(error => {
      if (id !== loadId || !dialog.open) return;
      if (error.name === 'NotAllowedError') {
        clearTimeout(loadTimer);
        codStatus('Press play to start.');
      } else if (error.name !== 'AbortError') codFailed(id);
    });
  }
  document.querySelectorAll('[data-cod-preview]').forEach(button => button.addEventListener('click', () => {
    const selected = packOf(button.dataset.codPreview);
    if (!selected) { showActionError('This preview is unavailable. Reload this page, or download the original file.'); return; }
    closeDownload();
    pack = selected;
    previewOpener = button;
    previewRow = button.closest('[data-versions]');
    stream = lightest(selected);
    if (!dialog.open) dialog.showModal();
    syncMotion();
    loadPart(0);
  }));
  addEventListener('oceans:viewchange', () => {
    if (dialog.open) {
      video.pause();
      dialog.close();
    }
    if (downloadDialog?.open) closeDownload();
    if (browserNotice?.open) browserNotice.close();
    window.archiveCredit?.close();
  });
  $('codPreviewClose').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', closeFromBackdrop);
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    ++loadId;
    clearTimeout(loadTimer);
    video.pause();
    video.removeAttribute('src');
    video.replaceChildren();
    video.preload = 'none';
    video.load();
    codStatus('');
    restoreFocus(previewOpener);
  });
  $('codPreviewRetry').addEventListener('click', () => loadPart(part));
  $('codPreviewDownload').addEventListener('click', () => {
    if (!pack) return;
    const file = pack.files[part];
    const label = pack.chapter + (pack.namedFiles ? ' / ' + file.name : pack.files.length > 1 ? ` / Part ${part + 1}` : '');
    const opener = previewOpener;
    dialog.close();
    askFile(file, label, opener);
  });
  ['playing', 'canplay'].forEach(name => video.addEventListener(name, () => {
    if (!dialog.open) return;
    clearTimeout(loadTimer);
    codStatus('');
  }));
  video.addEventListener('waiting', () => {
    if (dialog.open && $('codPreviewError').hidden) codStatus('Buffering…');
  });
  video.addEventListener('error', () => codFailed(loadId));
  document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) video.pause(); });
})();
