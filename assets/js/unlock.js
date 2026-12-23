(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
  const cfg = window.UNLOCK_CONFIG;
  const pack = new URLSearchParams(location.search).get('pack') || window.UNLOCK_DEFAULT || '';
  const info = Object.hasOwn(window.UNLOCK_PACKS, pack) ? window.UNLOCK_PACKS[pack] : null;
  const form = $('form'), input = $('key'), go = $('go'), paste = $('paste'), field = input.parentElement, status = $('status');
  const KEY = /^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/;
  let key = '', busy = false, quality = '', tries = 3;

  // The key inside whatever was pasted: with words around it, in lower case, or without its dashes.
  function findKey(text) {
    const up = text.toUpperCase().replace(/[\u2010-\u2015]/g, '-');
    const word = up.split(/[^A-Z0-9-]+/).find(part => KEY.test(part));
    if (word) return word;
    const flat = up.replace(/[^A-Z0-9]/g, '');
    return flat.length === 20 ? flat.match(/.{5}/g).join('-') : '';
  }

  // A key that opened its pack is kept in this browser, so reloading the page doesn't ask for it again.
  const SAVED = 'ocean-key-' + pack;
  const saved = {
    get() { try { return localStorage.getItem(SAVED) || ''; } catch { return ''; } },
    set(value) { try { value ? localStorage.setItem(SAVED, value) : localStorage.removeItem(SAVED); } catch {} }
  };

  const messages = {
    invalid: 'That key doesn’t match this pack. Copy it again from your Payhip order.',
    used: 'This key is already in use in another browser. Get your own free one.',
    expired: 'This key has expired. Get a new free one.',
    limit: 'You’ve used every download for this file. Get a new free key to download it again.',
    plays: 'You’ve opened this video too many times. Get a new free key to watch it again.',
    server: 'The download server isn’t answering. Your key is still good: try again in a minute.'
  };
  function say(text, bad, link) {
    status.textContent = text; status.classList.toggle('bad', !!bad);
    field.classList.toggle('bad', !!bad); input.setAttribute('aria-invalid', !!bad);
    if (link) { const a = el('a', 'Open Payhip'); a.href = cfg.store; status.append(' ', a); }
  }
  const fail = code => say(messages[code] || messages.server, true, ['used', 'expired', 'limit'].includes(code));

  let deviceId = null;
  try { deviceId = localStorage.getItem('ocean-device'); } catch {}
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    try { localStorage.setItem('ocean-device', deviceId); } catch {}
  }

  async function call(path, extra) {
    try {
      const res = await fetch(cfg.server + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pack, key, device: deviceId, ...extra }) });
      return await res.json();
    } catch { return { error: 'server' }; }
  }
  const until = at => 'Your key works in this browser until ' + new Date(at).toLocaleString('en', { weekday: 'long', hour: '2-digit', minute: '2-digit' }) + '.';

  function icon(d = 'M10 2v11m-4-4 4 4 4-4M3 14v3h14v-3') {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('fill', 'none'); s.setAttribute('aria-hidden', 'true');
    for (const [k, v] of Object.entries({ d, stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
    s.append(p); return s;
  }

  // One entry per game or scene; its parts sit together, each with its sizes.
  function group(files) {
    const map = new Map();
    for (const f of files) {
      const id = (f.group || '') + '/' + f.section;
      if (!map.has(id)) map.set(id, { group: f.group, title: f.section, poster: f.poster, focus: f.focus, parts: new Map() });
      const parts = map.get(id).parts;
      parts.set(f.label, [...(parts.get(f.label) || []), f]);
    }
    return [...map.values()];
  }

  // A part shows the chosen quality, or its best one when that doesn't exist.
  function drawPart(part) {
    const f = part.files.find(x => x.quality === quality) || part.files[0], many = part.many;
    part.box.replaceChildren();
    const about = el('p', '', 'about');
    about.append(el('strong', [part.label, f.quality].filter(Boolean).join(', ') || 'Full pack'));
    if (f.run) about.append(el('span', f.run));
    const b = el('button', '', 'get'); b.type = 'button';
    b.append(icon(), el('span', f.left < 1 ? 'No downloads left' : 'Download'));
    if (f.left > 0) b.append(' ', el('span', f.size, 'size'));
    b.setAttribute('aria-label', [f.left < 1 ? 'No downloads left for' : 'Download ' + f.size + ':', part.title, part.label, f.quality].filter(Boolean).join(' '));
    b.disabled = f.left < 1;
    b.addEventListener('click', () => download(f, b, part));
    const w = el('button', '', 'watch'); w.type = 'button';
    w.append(icon('M6 4v12l10-6Z'), el('span', 'Watch'));
    w.setAttribute('aria-label', ['Watch', part.title, part.label, f.quality].filter(Boolean).join(' '));
    w.addEventListener('click', () => watch(part, f));
    const acts = el('div', '', 'acts'); acts.append(w, b);
    part.box.append(about, acts);
    if (f.left > 0 && f.left < tries) part.box.append(el('p', f.left === 1 ? '1 download left' : f.left + ' downloads left', 'left'));
  }

  async function download(f, button, part) {
    if (busy) return;
    busy = true; button.classList.add('busy'); button.children[1].textContent = 'Preparing…'; say('Preparing your download…');
    const data = await call('/download', { file: f.id });
    busy = false;
    if (data.error) { if (data.error === 'limit') f.left = 0; fail(data.error); }
    else { f.left = data.left; $('facts').textContent = until(data.expiresAt); say('Download started.'); }
    const focused = document.activeElement === button;
    drawPart(part);
    if (focused) part.box.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    if (!data.error) {
      setTimeout(() => { if (status.textContent === 'Download started.') say(''); }, 6000);
      location.href = data.url;
      setTimeout(creditOnce, 1200, f, part);
    }
  }

  // The site's credit reminder, once per visit, when the first download has started.
  function creditOnce(f, part) {
    try { if (sessionStorage.getItem('oceansCreditedDownload') === 't') return; } catch {}
    if (player.open) return;
    const title = [...new Set([info.title, part.title, part.label])].filter(Boolean).join(' · ');
    if (window.archiveCredit?.show({ title, poster: f.poster, opener: document.activeElement })) try { sessionStorage.setItem('oceansCreditedDownload', 't'); } catch {}
  }

  // The player streams the real file, through a link that GitHub drops after an hour.
  // A link is kept for 50 minutes, so opening the same video again costs nothing.
  const player = $('player'), video = $('video'), links = new Map();
  let turn = 0, playing = null, lastStart = 0;
  function note(text) { $('playerStatus').textContent = text; $('playerStatus').hidden = !text; }
  async function load(f, at = 0, renew) {
    const id = ++turn;
    playing.file = f;
    video.pause(); video.removeAttribute('src'); video.load();
    [...$('playerQuality').children].forEach(n => n.setAttribute('aria-pressed', n.textContent === f.quality));
    note('Loading video…');
    let link = links.get(f.id);
    if (renew || !link || link.until < Date.now()) {
      const data = await call('/watch', { file: f.id });
      if (!data.error) {
        link = { url: data.url, until: Date.now() + 3e6 }; links.set(f.id, link);
        $('facts').textContent = until(data.expiresAt);
      }
      if (id !== turn || !player.open) return;
      if (data.error) { note(messages[data.error] || messages.server); return; }
    }
    lastStart = Date.now();
    video.src = link.url;
    if (at) video.currentTime = at;
    video.play().catch(e => { if (id === turn && e.name === 'NotAllowedError') note(''); });
  }
  function watch(part, f) {
    playing = { part };
    $('playerTitle').textContent = [part.title, part.label].filter(Boolean).join(', ');
    const seg = $('playerQuality');
    seg.replaceChildren(...part.files.map(x => {
      const b = el('button', x.quality); b.type = 'button';
      b.addEventListener('click', () => { if (x !== playing.file) load(x, video.currentTime); });
      return b;
    }));
    seg.parentElement.hidden = part.files.length < 2;
    player.showModal();
    load(f);
  }
  ['playing', 'canplay'].forEach(name => video.addEventListener(name, () => note('')));
  video.addEventListener('waiting', () => note('Buffering…'));
  video.addEventListener('error', () => {
    if (!player.open || !video.getAttribute('src')) return;
    // An old link has run out: ask for a new one and carry on from the same second.
    if (Date.now() - lastStart > 6e4) load(playing.file, video.currentTime, true);
    else { links.delete(playing.file.id); note('This video won’t play here. Try another quality, or download it.'); }
  });
  $('playerClose').addEventListener('click', () => player.close());
  player.addEventListener('click', e => { if (e.target === player) player.close(); });
  player.addEventListener('close', () => { turn++; video.pause(); video.removeAttribute('src'); video.load(); note(''); });

  function enter(data) {
    const items = group(data.files), rows = $('rows'), parts = [];
    rows.replaceChildren(); rows.classList.toggle('many', items.length > 6);
    const wide = items.length <= 6, heads = new Map();
    for (const item of items) {
      if (item.group && !heads.has(item.group)) {
        const head = el('li', '', 'group'), name = el('h3', item.group);
        name.tabIndex = -1; head.append(name, el('span', items.filter(i => i.group === item.group).length + ' videos'));
        heads.set(item.group, head); rows.append(head);
      }
      const row = el('li', '', 'row'), cover = el('div', '', 'cover'), side = el('div', '', 'side'), name = el('h3');
      const img = el('img'); img.src = item.poster; img.alt = ''; img.loading = 'lazy'; img.style.objectPosition = item.focus * 100 + '% 30%';
      cover.append(img);
      name.textContent = item.title;
      (wide ? cover : side).append(name);
      for (const [label, files] of item.parts) {
        const part = { title: item.title, label, files, box: el('div', '', 'part') };
        parts.push(part); side.append(part.box);
      }
      row.append(cover, side); rows.append(row);
    }

    // Packs made of several games get shortcuts to each one.
    const jump = $('jump');
    jump.hidden = heads.size < 2;
    jump.replaceChildren(...[...heads].map(([name, head]) => {
      const b = el('button', name.replace(' cutscenes', '')); b.type = 'button'; b.setAttribute('aria-label', 'Go to ' + name);
      b.addEventListener('click', () => { head.scrollIntoView({ block: 'start' }); head.firstChild.focus({ preventScroll: true }); });
      return b;
    }));

    tries = data.tries || 3;
    const choices = ['4K', '2K', '1080p'].filter(q => data.files.some(f => f.quality === q)), seg = $('quality');
    quality = choices[0] || '';
    seg.replaceChildren(...choices.map(q => {
      const b = el('button', q); b.type = 'button'; b.setAttribute('aria-pressed', q === quality);
      b.addEventListener('click', () => {
        if (busy || q === quality) return;
        quality = q;
        [...seg.children].forEach(n => n.setAttribute('aria-pressed', n === b));
        parts.forEach(drawPart);
      });
      return b;
    }));
    seg.hidden = choices.length < 2;
    parts.forEach(drawPart);

    $('listTitle').textContent = items.length === 1 ? '1 scene pack' : items.length + (wide ? ' scene packs' : ' videos');
    $('facts').textContent = data.expiresAt ? until(data.expiresAt)
      : `Your ${data.hours || 72} hours start when you first watch or download. You can download each file ${tries} times.`;
    $('facts').hidden = $('swap').hidden = false; form.hidden = true; $('open').hidden = false;
    document.body.classList.add('opened'); say(''); scrollTo(0, 0);
    $('title').focus({ preventScroll: true });
  }

  async function submit() {
    if (busy) return;
    const text = input.value.trim();
    if (!text) { say('Paste your key first.', true); input.focus(); return; }
    key = findKey(text);
    if (!key) { say('That key is incomplete. It looks like XXXXX-XXXXX-XXXXX-XXXXX.', true); input.focus(); return; }
    input.value = key;
    busy = true; go.disabled = true; go.textContent = 'Checking your key…'; say('');
    const data = await call('/unlock');
    busy = false; go.disabled = false; go.textContent = 'Unlock';
    if (data.error) { if (data.error !== 'server') saved.set(''); fail(data.error); input.select(); return; }
    saved.set(key);
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => enter(data));
    else enter(data);
  }
  form.addEventListener('submit', e => { e.preventDefault(); submit(); });
  input.addEventListener('input', e => {
    if (status.classList.contains('bad')) say('');
    paste.hidden = !canPaste || !!input.value;
    if (e.inputType === 'insertFromPaste' && findKey(input.value)) submit();
  });

  const canPaste = !!navigator.clipboard?.readText;
  paste.hidden = !canPaste;
  paste.addEventListener('click', async () => {
    let text = '';
    try { text = (await navigator.clipboard.readText()).trim(); } catch {}
    const found = findKey(text);
    if (!found) { say(text ? 'There’s no key on your clipboard. Copy it from your Payhip order.' : 'Paste your key into the field.', !!text); input.focus(); return; }
    input.value = found; paste.hidden = true; submit();
  });
  $('shop').href = cfg.store;

  // Without a pack in the address: pick the one the key is for. Hidden packs aren't in the store.
  if (!info) {
    form.hidden = true;
    document.body.classList.add('choosing');
    say('Which pack is your key for?');
    $('packs').firstChild.replaceChildren(...Object.entries(window.UNLOCK_PACKS).filter(([, item]) => !item.hidden).map(([id, item]) => {
      const li = el('li'), a = el('a'), img = el('img'), src = item.cover || item.poster;
      a.href = 'unlock.html?pack=' + id;
      img.src = src; img.alt = ''; img.width = img.height = 400; img.loading = 'lazy';
      img.style.objectPosition = item.coverFocus || (item.focus * 100 + '% 30%');
      a.append(img, el('span', item.title)); li.append(a);
      return li;
    }));
    $('packs').hidden = false;
    return;
  }
  if (pack.startsWith('six')) document.body.dataset.world = 'six';
  $('title').textContent = info.title;
  $('title').classList.toggle('long', info.title.length > 14);
  document.title = info.title + ' — Ocean’s Scenepacks';
  $('pic').src = info.cover || info.poster;
  $('pic').style.objectPosition = info.coverFocus || (info.focus * 100 + '% 30%');
  $('frame').hidden = false;

  // Inside TikTok, Instagram and similar apps the key would lock to the wrong browser.
  if (/FBAN|FBAV|FB_IAB|Instagram|Snapchat|Twitter|Line\/|Pinterest|Bytedance|ByteLocale|musical_ly|TikTok|\btrill\b|\bGSA\/|;\s*wv\b/i.test(navigator.userAgent)) {
    form.hidden = true;
    say('Open this page in Safari or Chrome. Downloads don’t work inside this app, and your key would lock to it.', true);
    const copy = $('copy');
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(location.href); copy.textContent = 'Link copied'; }
      catch { say('Copy this address and open it in Safari or Chrome: ' + location.href, true); }
    });
    return;
  }

  $('swap').addEventListener('click', () => { saved.set(''); location.reload(); });
  if (saved.get()) { input.value = saved.get(); paste.hidden = true; submit(); }
})();
