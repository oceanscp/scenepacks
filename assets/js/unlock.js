(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
  const cfg = window.UNLOCK_CONFIG;
  const pack = new URLSearchParams(location.search).get('pack') || window.UNLOCK_DEFAULT || '';
  const info = Object.hasOwn(window.UNLOCK_PACKS, pack) ? window.UNLOCK_PACKS[pack] : null;
  const form = $('form'), input = $('key'), go = $('go'), paste = $('paste'), field = input.parentElement, status = $('status');
  const KEY = /[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}/;
  const KEY_LENGTH = 23;
  let key = '', busy = false, quality = '';

  const messages = {
    invalid: 'That key doesn’t match this pack. Copy it again from your Payhip order.',
    used: 'This key is already in use in another browser. Get your own free one.',
    expired: 'This key has expired. Get a new free one.',
    limit: 'You’ve used every download for this file.',
    server: 'The download server isn’t answering. Your key is still good: try again in a minute.'
  };
  function say(text, bad, link) {
    status.textContent = text; status.classList.toggle('bad', !!bad);
    field.classList.toggle('bad', !!bad); input.setAttribute('aria-invalid', !!bad);
    if (link) { const a = el('a', 'Open Payhip'); a.href = cfg.store; status.append(' ', a); }
  }
  const fail = code => say(messages[code] || messages.server, true, code === 'used' || code === 'expired');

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

  function icon() {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('fill', 'none'); s.setAttribute('aria-hidden', 'true');
    for (const [k, v] of Object.entries({ d: 'M10 2v11m-4-4 4 4 4-4M3 14v3h14v-3', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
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
    if (f.left > 0) b.append(el('span', f.size, 'size'));
    b.setAttribute('aria-label', [f.left < 1 ? 'No downloads left for' : 'Download', part.title, part.label, f.quality, f.size].filter(Boolean).join(' '));
    b.disabled = f.left < 1;
    b.addEventListener('click', () => download(f, b, part));
    part.box.append(about, b);
    if (f.started && f.left > 0) part.box.append(el('p', f.left === 1 ? '1 download left' : f.left + ' downloads left', 'left'));
  }

  async function download(f, button, part) {
    if (busy) return;
    busy = true; button.classList.add('busy'); button.children[1].textContent = 'Preparing'; say('Preparing your download…');
    const data = await call('/download', { file: f.id });
    busy = false;
    if (data.error) { if (data.error === 'limit') f.left = 0; fail(data.error); }
    else { f.left = data.left; f.started = true; $('facts').textContent = until(data.expiresAt); say('Download started.'); }
    const focused = document.activeElement === button;
    drawPart(part);
    if (focused) part.box.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    if (!data.error) {
      setTimeout(() => { if (status.textContent === 'Download started.') say(''); }, 6000);
      location.href = data.url;
    }
  }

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
      : `Your ${data.hours || 72} hours start with the first download. You can download each file ${data.tries || 3} times.`;
    $('facts').hidden = false; form.hidden = true; $('open').hidden = false;
    document.body.classList.add('opened'); say(''); scrollTo(0, 0);
    $('title').focus({ preventScroll: true });
  }

  async function submit() {
    if (busy) return;
    key = input.value.trim().toUpperCase();
    if (!key) { say('Paste your key first.', true); input.focus(); return; }
    busy = true; go.disabled = true; go.textContent = 'Checking your key…'; say('');
    const data = await call('/unlock');
    busy = false; go.disabled = false; go.textContent = 'Unlock';
    if (data.error) { fail(data.error); input.select(); return; }
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => enter(data));
    else enter(data);
  }
  form.addEventListener('submit', e => { e.preventDefault(); submit(); });
  input.addEventListener('input', e => {
    if (status.classList.contains('bad')) say('');
    paste.hidden = !canPaste || !!input.value;
    if (e.inputType === 'insertFromPaste' && input.value.trim().length >= KEY_LENGTH) submit();
  });

  const canPaste = !!navigator.clipboard?.readText;
  paste.hidden = !canPaste;
  paste.addEventListener('click', async () => {
    let text = '';
    try { text = (await navigator.clipboard.readText()).trim().toUpperCase(); } catch {}
    const found = text.match(KEY);
    if (!found) { say(text ? 'There’s no key on your clipboard. Copy it from your Payhip order.' : 'Paste your key into the field.', !!text); input.focus(); return; }
    input.value = found[0]; paste.hidden = true; submit();
  });
  $('shop').href = cfg.store;

  if (!info) {
    form.hidden = true;
    say('This link is incomplete. Open the one that came with your Payhip order.', true);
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
  }
})();
