/* ===================== MusiqaUz =====================
   Musiqa manbasi: Audius API (tekin, to'liq uzunlikdagi qo'shiqlar)
   Izoh: Audius qoidasiga ko'ra sanatkorlar nomi har doim ko'rsatiladi.
======================================================= */
const $ = s => document.querySelector(s), au = $('#au'), view = $('#view');
const APP = 'MusiqaUz', BASE = 'https://api.audius.co/v1';
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }
};

/* ---------- Holat ---------- */
let queue = [], idx = -1, shuffle = false, repeat = false;
let curView = 'home', curArg, navToken = 0, started = false, errs = 0;
let likes = store.get('likes', []), saved = store.get('saved', []), hist = store.get('hist', []);
let pls = store.get('pls', []), follows = store.get('follows', []);
let homeTime = store.get('homeTime', 'week');
const stack = [], lists = {}, cache = {};

/* ---------- API ---------- */
async function api(path, p = {}) {
  const key = path + JSON.stringify(p);
  if (cache[key]) return cache[key];
  const u = new URL(BASE + path);
  u.searchParams.set('app_name', APP);
  for (const k in p) u.searchParams.set(k, p[k]);
  const r = await fetch(u);
  if (!r.ok) throw new Error(r.status);
  return cache[key] = (await r.json()).data;
}
const IT = 'https://itunes.apple.com';
async function itunes(path, p = {}) {
  const key = 'it' + path + JSON.stringify(p);
  if (cache[key]) return cache[key];
  const u = new URL(IT + path);
  for (const k in p) u.searchParams.set(k, p[k]);
  const r = await fetch(u);
  if (!r.ok) throw new Error(r.status);
  return cache[key] = (await r.json()).results || [];
}
const normI = r => ({
  id: 'it_' + r.trackId, title: r.trackName, artist: r.artistName, artistId: 'it_' + r.artistId, handle: '',
  img: (r.artworkUrl100 || '').replace('100x100bb', '400x400bb'), sec: 30, genre: r.primaryGenreName || '', src: r.previewUrl, prev: true
});
const itTracks = a => a.filter(r => r.kind === 'song' && r.previewUrl).map(normI);
const itSearch = q => itunes('/search', { media: 'music', entity: 'song', limit: 30, term: q }).then(itTracks);
const itArtists = ts => { const m = new Map(); ts.forEach(t => { if (!m.has(t.artistId)) m.set(t.artistId, { id: t.artistId, name: t.artist, img: '', followers: null }) }); return [...m.values()] };
const tag = t => t.prev ? '<em class="tag">30s</em>' : '';
const pic = o => o ? (o['480x480'] || o['1000x1000'] || o['150x150'] || '') : '';
const okTrack = t => t && t.is_streamable !== false && t.access?.stream !== false && !t.is_delete && t.user;
const normT = t => ({
  id: t.id, title: t.title, artist: t.user.name, artistId: t.user.id, handle: t.user.handle,
  img: pic(t.artwork), sec: t.duration, genre: t.genre || '',
  src: `${BASE}/tracks/${t.id}/stream?app_name=${APP}`
});
const normU = u => ({ id: u.id, name: u.name, handle: u.handle, img: pic(u.profile_picture), followers: u.follower_count || 0, tracks: u.track_count || 0 });
const tracksOf = d => (d || []).filter(okTrack).map(normT);
const usersOfTracks = d => {
  const m = new Map();
  (d || []).filter(okTrack).forEach(t => { if (!m.has(t.user.id)) m.set(t.user.id, normU(t.user)) });
  return [...m.values()];
};

/* ---------- Yordamchilar ---------- */
const fmt = s => isFinite(s) && s > 0 ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ico = n => `<i class="bx ${n}"></i>`;
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h };
const ph = k => { const h = hue(k); return 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},70%,55%)"/><stop offset="1" stop-color="hsl(${(h + 60) % 360},70%,38%)"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/></svg>`) };
const cover = o => o.img || ph(o.id);
const im = o => `<img loading="lazy" src="${esc(cover(o))}" data-ph="${ph(o.id)}" onerror="this.onerror=null;this.src=this.dataset.ph" alt="">`;
const isL = t => likes.some(x => x.id === t.id), isS = t => saved.some(x => x.id === t.id);
const isF = id => follows.some(x => x.id === id);
const cur = () => queue[idx];
const num = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : n;
let toastTm;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastTm); toastTm = setTimeout(() => t.classList.remove('show'), 2200) }

/* ---------- Kartalar va qatorlar ---------- */
function cards(id, tracks) {
  lists[id] = tracks;
  if (!tracks.length) return '<div class="msg">Hozircha bo\'sh</div>';
  return `<div class="grid">${tracks.map((t, i) => `<div class="card ${cur()?.id === t.id ? 'now' : ''}" data-l="${id}" data-i="${i}">
    ${im(t)}<button class="sv ${isS(t) ? 'on' : ''}" data-save="${t.id}" data-l="${id}" data-i="${i}" title="Saqlash">${ico(isS(t) ? 'bxs-bookmark' : 'bx-bookmark')}</button>
    <div class="play">${ico('bx-play')}</div><b>${esc(t.title)}${tag(t)}</b><span class="alink" data-artist="${t.artistId}">${esc(t.artist)}</span></div>`).join('')}</div>`;
}
function rows(id, tracks, rm) {
  lists[id] = tracks;
  if (!tracks.length) return '<div class="msg">Hozircha bo\'sh</div>';
  return `<div class="list">${tracks.map((t, i) => `<div class="row ${cur()?.id === t.id ? 'now' : ''}" data-l="${id}" data-i="${i}">
    ${im(t)}<div class="t">${esc(t.title)}${tag(t)}<div class="m"><span class="alink" data-artist="${t.artistId}">${esc(t.artist)}</span></div></div>
    <div class="m al t">${esc(t.genre)}</div><div class="m du">${fmt(t.sec)}</div>
    <div class="acts">
      <button class="lk ${isL(t) ? 'on' : ''}" data-like="${t.id}" data-l="${id}" data-i="${i}" title="Sevimli">${ico(isL(t) ? 'bxs-heart' : 'bx-heart')}</button>
      <button class="${isS(t) ? 'on' : ''}" data-save="${t.id}" data-l="${id}" data-i="${i}" title="Saqlash">${ico(isS(t) ? 'bxs-bookmark' : 'bx-bookmark')}</button>
      ${rm ? `<button class="rm" data-rm="${i}" data-l="${id}" title="Olib tashlash">${ico('bx-trash')}</button>` : `<button data-add="1" data-l="${id}" data-i="${i}" title="Qo'shish">${ico('bx-plus-circle')}</button>`}
    </div></div>`).join('')}</div>`;
}
function artistCards(arr) {
  if (!arr.length) return '<div class="msg">Sanatkor topilmadi</div>';
  return `<div class="grid">${arr.map(a => `<div class="acard" data-artist="${a.id}">${im(a)}<b>${esc(a.name)}</b><span>${a.followers != null ? num(a.followers) + ' obunachi' : 'Sanatkor'}</span></div>`).join('')}</div>`;
}
const skel = n => `<div class="grid">${'<div class="skel"></div>'.repeat(n)}</div>`;
const err = '<div class="msg">Yuklab bo\'lmadi. Internetni tekshiring va qayta urinib ko\'ring.</div>';
const phead = (title, id, extra = '') => `<div class="phead"><h2>${title}</h2><div class="pact">
  <button class="btn" data-playall="${id}">${ico('bx-play')} Ijro</button>
  <button class="btn ghost" data-shuffleall="${id}">${ico('bx-shuffle')} Aralash</button>${extra}</div></div>`;

/* ---------- Bo'limlar ---------- */
const GENRES = ['Electronic', 'Hip-Hop/Rap', 'Pop', 'Rock', 'Lo-Fi', 'Ambient', 'Jazz', 'R&B/Soul', 'Latin', 'Metal', 'Classical', 'Reggae', 'Trap', 'House', 'Techno', 'Folk', 'Country', 'World', 'Acoustic', 'Funk'];
const HOME_SECS = [['bx-headphone', 'Electronic'], ['bx-microphone', 'Hip-Hop/Rap'], ['bx-music', 'Pop'], ['bx-guitar-amp', 'Rock'], ['bx-coffee-togo', 'Lo-Fi'], ['bx-wind', 'Ambient'], ['bx-bong', 'Jazz']];
const HOME_IT = [['bxs-hot', 'Mashhur xitlar', 'top hits'], ['bx-world', 'O\'zbek musiqa', 'uzbek'], ['bx-globe', 'Rus musiqa', 'russian pop'], ['bx-album', 'Bollywood', 'bollywood']];
const TIMES = [['week', 'Hafta'], ['month', 'Oy'], ['allTime', 'Hamma vaqt']];

$('#gbar').innerHTML = `<button class="chip active" data-g="">Hammasi</button>` + GENRES.map(g => `<button class="chip" data-g="${esc(g)}">${esc(g)}</button>`).join('');
$('#gbar').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; $('#q').value = ''; b.dataset.g ? go('genres', b.dataset.g) : go('home') };

async function go(v, arg, back) {
  if (!back && started && !(v === curView && arg === curArg) && !(v === 'search' && curView === 'search')) {
    stack.push([curView, curArg]); if (stack.length > 30) stack.shift();
  }
  started = true; curView = v; curArg = arg;
  const tok = ++navToken, live = () => tok === navToken;
  $('#backBtn').hidden = !stack.length;
  const navOf = { artist: 'artists', playlist: 'playlists' }[v] || v;
  document.querySelectorAll('.nav[data-v]').forEach(b => b.classList.toggle('active', b.dataset.v === navOf));
  document.querySelectorAll('#gbar .chip').forEach(b => b.classList.toggle('active', v === 'genres' ? b.dataset.g === arg : (v === 'home' && b.dataset.g === '')));
  window.scrollTo({ top: 0 });

  if (v === 'home') {
    view.innerHTML = `<div class="tchips">${TIMES.map(([k, n]) => `<button class="chip ${k === homeTime ? 'active' : ''}" data-time="${k}">${n}</button>`).join('')}</div>
      <h2>${ico('bxs-hot')} Trenddagilar</h2><div id="trend">${skel(6)}</div>
      <h2>${ico('bx-user-voice')} Mashhur sanatkorlar</h2><div id="topA">${skel(6)}</div>` +
      HOME_IT.map(([ic, n], i) => `<h2>${ico(ic)} ${n} <em class="tag">30s</em></h2><div id="it${i}">${skel(6)}</div>`).join('') +
      HOME_SECS.map(([ic, g], i) => `<h2>${ico(ic)} ${esc(g)}</h2><div id="sec${i}">${skel(6)}</div>`).join('');
    api('/tracks/trending', { limit: 50, time: homeTime }).then(d => {
      if (!live()) return;
      $('#trend').innerHTML = cards('trend', tracksOf(d).slice(0, 12));
      $('#topA').innerHTML = artistCards(usersOfTracks(d).slice(0, 12));
    }).catch(() => { if (live()) $('#trend').innerHTML = $('#topA').innerHTML = err });
    HOME_IT.forEach(([, , q], i) => itSearch(q)
      .then(t => { if (live()) $('#it' + i).innerHTML = cards('it' + i, t.slice(0, 12)) })
      .catch(() => { if (live()) $('#it' + i).innerHTML = err }));
    HOME_SECS.forEach(([, g], i) => api('/tracks/trending', { genre: g, limit: 12, time: homeTime })
      .then(d => { if (live()) $('#sec' + i).innerHTML = cards('home' + i, tracksOf(d)) })
      .catch(() => { if (live()) $('#sec' + i).innerHTML = err }));

  } else if (v === 'search') {
    const q = (arg ?? $('#q').value).trim();
    if (!q) { view.innerHTML = '<div class="msg">Yuqoridagi qidiruv maydoniga qo\'shiq yoki sanatkor nomini yozing</div>'; return }
    view.innerHTML = `<h2>"${esc(q)}" natijalari</h2>${skel(8)}`;
    const [ur, tr, ir] = await Promise.allSettled([api('/users/search', { query: q, limit: 8 }), api('/tracks/search', { query: q, limit: 30 }), itSearch(q)]);
    if (!live()) return;
    if (ur.status === 'rejected' && tr.status === 'rejected' && ir.status === 'rejected') { view.innerHTML = `<h2>"${esc(q)}"</h2>` + err; return }
    const its = ir.status === 'fulfilled' ? ir.value : [];
    let us = ur.status === 'fulfilled' ? ur.value.map(normU) : [];
    const seen = new Set(us.map(u => u.name.toLowerCase()));
    us = [...us, ...itArtists(its).filter(a => !seen.has(a.name.toLowerCase())).slice(0, 8)];
    const ts = [...(tr.status === 'fulfilled' ? tracksOf(tr.value) : []), ...its];
    view.innerHTML = `<h2>"${esc(q)}" natijalari</h2>` +
      (us.length ? `<h2>${ico('bx-user-voice')} Sanatkorlar</h2>${artistCards(us)}` : '') +
      (ts.length ? `<h2>${ico('bx-music')} Qo'shiqlar (${ts.length})</h2>${rows('s', ts)}` : '') +
      (!us.length && !ts.length ? '<div class="msg">Hech narsa topilmadi. Boshqa nom bilan urinib ko\'ring.</div>' : '');

  } else if (v === 'genres') {
    view.innerHTML = `<h2>${esc(arg)}</h2>${skel(8)}`;
    try {
      const [a, b] = await Promise.allSettled([api('/tracks/trending', { genre: arg, limit: 40, time: 'month' }), itSearch(arg.split('/')[0])]);
      if (!live()) return;
      if (a.status === 'rejected' && b.status === 'rejected') { view.innerHTML = err; return }
      const t = a.status === 'fulfilled' ? tracksOf(a.value) : [], it = b.status === 'fulfilled' ? b.value : [];
      view.innerHTML = phead(esc(arg), 'g') + cards('g', t) + (it.length ? `<h2>Mashhur ${esc(arg)} <em class="tag">30s</em></h2>${cards('gi', it)}` : '');
    } catch { if (live()) view.innerHTML = err }

  } else if (v === 'artists') {
    view.innerHTML = (follows.length ? `<h2>${ico('bxs-heart')} Obunalar</h2>${artistCards(follows)}` : '') +
      `<h2>${ico('bx-user-voice')} Mashhur sanatkorlar</h2><div id="all">${skel(10)}</div>`;
    try {
      const d = await api('/tracks/trending', { limit: 100, time: 'allTime' });
      if (live()) $('#all').innerHTML = artistCards(usersOfTracks(d).slice(0, 40));
    } catch { if (live()) $('#all').innerHTML = err }

  } else if (v === 'artist' && String(arg).startsWith('it_')) {
    view.innerHTML = skel(4);
    try {
      const r = await itunes('/lookup', { id: arg.slice(3), entity: 'song', limit: 50 });
      if (!live()) return;
      const t = itTracks(r), name = r[0]?.artistName || t[0]?.artist || 'Sanatkor';
      view.innerHTML = `<div class="ahead">${im({ id: arg, img: '' })}<div><h1>${esc(name)}</h1><p>Apple katalogi · qo'shiqlar 30 soniyalik preview</p>
        <div class="pact"><button class="btn" data-playall="art">${ico('bx-play')} Ijro</button>
        <button class="btn ghost" data-shuffleall="art">${ico('bx-shuffle')} Aralash</button>
        <button class="btn ${isF(arg) ? 'on' : ''}" data-follow="${arg}" data-n="${esc(name)}" data-h="" data-img="" data-f="0">${ico(isF(arg) ? 'bxs-heart' : 'bx-heart')} ${isF(arg) ? 'Obuna bo\'lingan' : 'Obuna'}</button></div></div></div>
        <h2>Qo'shiqlar</h2>${rows('art', t)}`;
    } catch { if (live()) view.innerHTML = err }

  } else if (v === 'artist') {
    view.innerHTML = skel(4);
    try {
      const [u, d] = await Promise.all([api('/users/' + arg), api('/users/' + arg + '/tracks', { limit: 50 })]);
      if (!live()) return;
      const a = normU(u), t = tracksOf(d);
      view.innerHTML = `<div class="ahead">${im(a)}<div><h1>${esc(a.name)}</h1><p>@${esc(a.handle)} · ${num(a.followers)} obunachi · ${a.tracks} ta trek</p>
        <div class="pact"><button class="btn" data-playall="art">${ico('bx-play')} Ijro</button>
        <button class="btn ghost" data-shuffleall="art">${ico('bx-shuffle')} Aralash</button>
        <button class="btn ${isF(a.id) ? 'on' : ''}" data-follow="${a.id}" data-n="${esc(a.name)}" data-h="${esc(a.handle)}" data-img="${esc(a.img)}" data-f="${a.followers}">${ico(isF(a.id) ? 'bxs-heart' : 'bx-heart')} ${isF(a.id) ? 'Obuna bo\'lingan' : 'Obuna'}</button></div></div></div>
        <h2>Qo'shiqlar</h2>${rows('art', t)}`;
    } catch { if (live()) view.innerHTML = err }

  } else if (v === 'likes') { view.innerHTML = phead('Sevimlilar', 'likes') + rows('likes', likes)
  } else if (v === 'saved') { view.innerHTML = phead('Saqlanganlar', 'saved') + rows('saved', saved)
  } else if (v === 'history') { view.innerHTML = phead('Tarix', 'hist') + rows('hist', hist)
  } else if (v === 'queue') { view.innerHTML = `<h2>Navbat</h2>` + rows('q', queue)

  } else if (v === 'playlists') {
    view.innerHTML = `<h2>Pleylistlar</h2><div class="newpl"><input id="plNew" placeholder="Yangi pleylist nomi" maxlength="40"><button data-mk="1" title="Yaratish">${ico('bx-plus')}</button></div>` +
      (pls.length ? `<div class="grid">${pls.map(p => `<div class="acard" data-pl="${p.id}" style="text-align:left"><img src="${esc(p.tracks[0] ? cover(p.tracks[0]) : ph(p.id))}" style="border-radius:12px" alt=""><b>${esc(p.name)}</b><span>${p.tracks.length} ta trek</span></div>`).join('')}</div>` : '<div class="msg">Hali pleylist yo\'q. Yuqoridan yarating, keyin har qo\'shiqdagi + tugmasi bilan qo\'shing.</div>');

  } else if (v === 'playlist') {
    const p = pls.find(x => x.id === arg);
    if (!p) { go('playlists'); return }
    view.innerHTML = phead(esc(p.name), 'pl', `<button class="btn ghost danger" data-delpl="${p.id}">${ico('bx-trash')} O'chirish</button>`) + rows('pl', p.tracks, true);
  }
}

/* ---------- Pleer ---------- */
function play(list, i) { queue = [...list]; idx = i; errs = 0; load(true) }
function load(autoplay) {
  const t = cur(); if (!t) return;
  au.src = t.src; if (autoplay) au.play().catch(() => {});
  const art = $('#pArt'); art.src = cover(t); art.onerror = () => { art.onerror = null; art.src = ph(t.id) };
  $('#pTitle').textContent = t.title;
  $('#pArtist').innerHTML = `<span class="alink" data-artist="${t.artistId}">${esc(t.artist)}</span>${tag(t)}`;
  document.title = t.title + ' — ' + t.artist;
  if (autoplay) { hist = [t, ...hist.filter(x => x.id !== t.id)].slice(0, 50); store.set('hist', hist) }
  syncBtns(); setColors(t); media(t);
  document.querySelectorAll('.card,.row').forEach(e => e.classList.toggle('now', lists[e.dataset.l]?.[e.dataset.i]?.id === t.id));
}
function nextTrack(dir = 1) {
  if (!queue.length) return;
  idx = shuffle && queue.length > 1 ? (idx + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length : (idx + dir + queue.length) % queue.length;
  load(true);
}
$('#pp').onclick = () => { if (!cur()) { const l = Object.values(lists).find(x => x.length); if (l) play(l, 0); return } au.paused ? au.play() : au.pause() };
$('#next').onclick = () => nextTrack(1);
$('#prev').onclick = () => { if (au.currentTime > 3) au.currentTime = 0; else nextTrack(-1) };
$('#shuf').onclick = e => { shuffle = !shuffle; e.currentTarget.classList.toggle('on', shuffle); toast(shuffle ? 'Aralash yoqildi' : 'Aralash o\'chirildi') };
$('#rep').onclick = e => { repeat = !repeat; e.currentTarget.classList.toggle('on', repeat); toast(repeat ? 'Takrorlash yoqildi' : 'Takrorlash o\'chirildi') };
au.onplay = () => $('#pp').innerHTML = ico('bx-pause'); au.onpause = () => $('#pp').innerHTML = ico('bx-play');
au.onended = () => { if (repeat) { au.currentTime = 0; au.play() } else nextTrack(1) };
au.onerror = () => { if (!cur()) return; if (++errs > 3) { toast('Musiqa yuklanmadi. Internetni tekshiring.'); return } toast('Bu trek ochilmadi, keyingisiga o\'tildi'); nextTrack(1) };
au.onplaying = () => errs = 0;
let lastSave = 0;
au.ontimeupdate = () => {
  $('#cur').textContent = fmt(au.currentTime); $('#dur').textContent = fmt(au.duration);
  if (au.duration) $('#seek').value = au.currentTime / au.duration * 100;
  if (Date.now() - lastSave > 4000 && cur()) { lastSave = Date.now(); store.set('last', { t: cur(), time: au.currentTime }) }
};
$('#seek').oninput = e => { if (au.duration) au.currentTime = e.target.value / 100 * au.duration };
function volIcon() { $('#mute').innerHTML = ico(au.muted || au.volume === 0 ? 'bx-volume-mute' : au.volume < .5 ? 'bx-volume-low' : 'bx-volume-full') }
$('#vol').oninput = e => { au.muted = false; au.volume = e.target.value; store.set('vol', au.volume); volIcon() };
au.volume = store.get('vol', .8); $('#vol').value = au.volume; volIcon();
$('#mute').onclick = () => { au.muted = !au.muted; volIcon() };
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); $('#pp').click() }
  if (e.code === 'ArrowRight') au.currentTime += 5;
  if (e.code === 'ArrowLeft') au.currentTime -= 5;
  if (e.code === 'KeyN') nextTrack(1);
  if (e.code === 'KeyL' && cur()) toggleLike(cur());
});
function media(t) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: t.img ? [{ src: t.img, sizes: '480x480' }] : [] });
    navigator.mediaSession.setActionHandler('play', () => au.play());
    navigator.mediaSession.setActionHandler('pause', () => au.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => $('#prev').click());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack(1));
  } catch {}
}

/* ---------- Sevimli / Saqlash / Pleylist ---------- */
function toggleIn(arr, key, t) { const i = arr.findIndex(x => x.id === t.id); i >= 0 ? arr.splice(i, 1) : arr.unshift(t); store.set(key, arr) }
function refreshBtns(t) {
  const l = isL(t), s = isS(t);
  document.querySelectorAll(`[data-like="${t.id}"]`).forEach(b => { b.classList.toggle('on', l); b.innerHTML = ico(l ? 'bxs-heart' : 'bx-heart') });
  document.querySelectorAll(`[data-save="${t.id}"]`).forEach(b => { b.classList.toggle('on', s); b.innerHTML = ico(s ? 'bxs-bookmark' : 'bx-bookmark') });
  syncBtns();
}
function toggleLike(t) { toggleIn(likes, 'likes', t); toast(isL(t) ? 'Sevimlilarga qo\'shildi' : 'Sevimlilardan olindi'); curView === 'likes' ? go('likes', undefined, true) : refreshBtns(t) }
function toggleSave(t) { toggleIn(saved, 'saved', t); toast(isS(t) ? 'Saqlandi' : 'Saqlanganlardan olindi'); curView === 'saved' ? go('saved', undefined, true) : refreshBtns(t) }
function syncBtns() {
  const t = cur(), l = t && isL(t), s = t && isS(t);
  $('#pLike').classList.toggle('on', !!l); $('#pLike').innerHTML = ico(l ? 'bxs-heart' : 'bx-heart');
  $('#pSave').classList.toggle('on', !!s); $('#pSave').innerHTML = ico(s ? 'bxs-bookmark' : 'bx-bookmark');
}
$('#pLike').classList.add('lk');
$('#pLike').onclick = () => cur() && toggleLike(cur());
$('#pSave').onclick = () => cur() && toggleSave(cur());
$('#pAdd').onclick = () => cur() && openAdd(cur());

const modal = $('#modal');
function closeModal() { modal.classList.remove('open'); modal.innerHTML = '' }
function openAdd(t) {
  modal._t = t;
  modal.innerHTML = `<div class="box"><div class="mh"><b>${esc(t.title)}</b><button data-close>${ico('bx-x')}</button></div>
    <button class="mi" data-act="next">${ico('bx-skip-next-circle')} Keyingi bo'lib ijro etish</button>
    <button class="mi" data-act="queue">${ico('bx-list-plus')} Navbat oxiriga qo'shish</button>
    <div class="ms">Pleylistlar</div>
    ${pls.map(p => `<button class="mi" data-addpl="${p.id}">${ico(p.tracks.some(x => x.id === t.id) ? 'bxs-check-circle' : 'bx-music')} ${esc(p.name)}<small>${p.tracks.length}</small></button>`).join('') || '<div class="m" style="padding:8px 12px;color:var(--muted)">Hali pleylist yo\'q</div>'}
    <div class="newpl" style="margin:12px 0 0"><input id="plName" placeholder="Yangi pleylist nomi" maxlength="40"><button data-act="newpl">${ico('bx-plus')}</button></div></div>`;
  modal.classList.add('open');
}
function newPlaylist(name) {
  name = (name || '').trim(); if (!name) { toast('Nom yozing'); return null }
  const p = { id: 'p' + Date.now().toString(36), name, tracks: [] }; pls.push(p); store.set('pls', pls); return p;
}
modal.onclick = e => {
  const t = modal._t;
  if (e.target === modal || e.target.closest('[data-close]')) return closeModal();
  const b = e.target.closest('[data-act],[data-addpl]'); if (!b) return;
  if (b.dataset.addpl) {
    const p = pls.find(x => x.id === b.dataset.addpl), i = p.tracks.findIndex(x => x.id === t.id);
    i >= 0 ? p.tracks.splice(i, 1) : p.tracks.push(t); store.set('pls', pls);
    toast(i >= 0 ? 'Pleylistdan olindi' : '"' + p.name + '" ga qo\'shildi'); return openAdd(t);
  }
  const a = b.dataset.act;
  if (a === 'next') { if (!queue.length) play([t], 0); else queue.splice(idx + 1, 0, t); toast('Keyingi bo\'lib qo\'shildi'); closeModal() }
  if (a === 'queue') { if (!queue.length) play([t], 0); else queue.push(t); toast('Navbatga qo\'shildi'); closeModal() }
  if (a === 'newpl') { const p = newPlaylist($('#plName').value); if (p) { p.tracks.push(t); store.set('pls', pls); toast('"' + p.name + '" yaratildi'); closeModal() } }
};

/* ---------- Rangni muqovadan olish ---------- */
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2; let h = 0, s = 0;
  if (M !== m) { const d = M - m; s = l > .5 ? d / (2 - M - m) : d / (M + m); h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60 }
  return [h, s, l];
}
function applyHue(h, s = .7, l = .55) {
  const root = document.documentElement.style;
  root.setProperty('--accent', `hsl(${h} ${s * 100}% ${l * 100}%)`);
  root.setProperty('--accent2', `hsl(${(h + 55) % 360} ${s * 100}% ${l * 100}%)`);
}
function setColors(t) {
  const fallback = () => applyHue(hue(t.id));
  if (!t.img) return fallback();
  const i = new Image(); i.crossOrigin = 'anonymous';
  i.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d');
      x.drawImage(i, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0, n = 0;
      for (let k = 0; k < d.length; k += 4) { const w = 1 + (Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2])) / 40; r += d[k] * w; g += d[k + 1] * w; b += d[k + 2] * w; n += w }
      const [h, s, l] = rgb2hsl(r / n, g / n, b / n); applyHue(h, Math.max(s, .55), Math.min(Math.max(l, .45), .62));
    } catch { fallback() }
  };
  i.onerror = fallback; i.src = t.img;
}

/* ---------- Hodisalar ---------- */
function playAllFrom(id, shuf) {
  const l = lists[id]; if (!l || !l.length) return toast('Ro\'yxat bo\'sh');
  shuffle = !!shuf; $('#shuf').classList.toggle('on', shuffle);
  play(l, shuf ? Math.floor(Math.random() * l.length) : 0);
}
view.addEventListener('click', e => {
  const g = s => e.target.closest(s);
  let b;
  if (b = g('[data-like]')) { e.stopPropagation(); return toggleLike(lists[b.dataset.l][b.dataset.i]) }
  if (b = g('[data-save]')) { e.stopPropagation(); return toggleSave(lists[b.dataset.l][b.dataset.i]) }
  if (b = g('[data-add]')) { e.stopPropagation(); return openAdd(lists[b.dataset.l][b.dataset.i]) }
  if (b = g('[data-rm]')) {
    const p = pls.find(x => x.id === curArg); p.tracks.splice(+b.dataset.rm, 1); store.set('pls', pls); return go('playlist', curArg, true);
  }
  if (b = g('[data-artist]')) { e.stopPropagation(); return go('artist', b.dataset.artist) }
  if (b = g('[data-playall]')) return playAllFrom(b.dataset.playall, false);
  if (b = g('[data-shuffleall]')) return playAllFrom(b.dataset.shuffleall, true);
  if (b = g('[data-follow]')) {
    const d = b.dataset, i = follows.findIndex(x => x.id === d.follow);
    i >= 0 ? follows.splice(i, 1) : follows.push({ id: d.follow, name: d.n, handle: d.h, img: d.img, followers: d.follow.startsWith('it_') ? null : +d.f });
    store.set('follows', follows); toast(i >= 0 ? 'Obuna bekor qilindi' : 'Obuna bo\'ldingiz'); return go('artist', curArg, true);
  }
  if (b = g('[data-time]')) { homeTime = b.dataset.time; store.set('homeTime', homeTime); return go('home', undefined, true) }
  if (b = g('[data-mk]')) { const p = newPlaylist($('#plNew').value); if (p) go('playlists', undefined, true); return }
  if (b = g('[data-delpl]')) {
    if (!confirm('Bu pleylist o\'chirilsinmi?')) return;
    pls = pls.filter(x => x.id !== b.dataset.delpl); store.set('pls', pls); return go('playlists');
  }
  if (b = g('[data-pl]')) return go('playlist', b.dataset.pl);
  if (b = g('[data-l]')) play(lists[b.dataset.l], +b.dataset.i);
});
$('#pArtist').addEventListener('click', e => { const a = e.target.closest('[data-artist]'); if (a) go('artist', a.dataset.artist) });
document.addEventListener('keydown', e => { if (e.target.id === 'plNew' && e.key === 'Enter') document.querySelector('[data-mk]').click(); if (e.target.id === 'plName' && e.key === 'Enter') document.querySelector('[data-act="newpl"]').click(); if (e.key === 'Escape') closeModal() });
document.querySelectorAll('.nav[data-v]').forEach(b => b.onclick = () => { if (b.dataset.v !== 'search') $('#q').value = ''; go(b.dataset.v) });
$('#backBtn').onclick = () => { const s = stack.pop(); if (!s) return; if (s[0] === 'search') $('#q').value = s[1] || ''; go(s[0], s[1], true) };
let tm;
$('#q').addEventListener('input', e => { clearTimeout(tm); const v = e.target.value.trim(); tm = setTimeout(() => v ? go('search', v) : go('home'), 450) });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(tm); const v = e.target.value.trim(); v && go('search', v) } });

/* ---------- Dark / Light ---------- */
function themeIcon() { const d = document.documentElement.dataset.theme === 'dark'; document.querySelectorAll('#themeBtn i,#themeBtn2 i').forEach(i => i.className = 'bx ' + (d ? 'bx-sun' : 'bx-moon')) }
function theme() { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('theme', t); themeIcon() }
$('#themeBtn').onclick = $('#themeBtn2').onclick = theme;
document.documentElement.dataset.theme = store.get('theme', 'dark'); themeIcon();

/* ---------- Boshlash ---------- */
go('home');
const last = store.get('last', null);
if (last && last.t) { // oxirgi tinglangan qo'shiqni to'xtagan joyidan tiklash
  queue = [last.t]; idx = 0; load(false);
  au.addEventListener('loadedmetadata', () => { if (last.time < au.duration - 2) au.currentTime = last.time }, { once: true });
}
