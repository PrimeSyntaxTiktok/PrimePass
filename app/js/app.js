/* Veyl — application. */
(function () {
  'use strict';
  const V = window.Vault, C = window.Cloud, Q = window.Quick, P = window.Platform, I = window.Icon.svg, ls = C.ls;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mobile = () => matchMedia('(max-width: 760px)').matches;
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(V.rand(16), b => b.toString(16).padStart(2, '0')).join(''));

  const CATS = ['Personnel', 'Travail', 'Finance', 'Gaming', 'Autre'];
  const CAT_COLORS = { Personnel: '#8c6dff', Travail: '#5fc8ff', Finance: '#4fe3a4', Gaming: '#ff7ac6', Autre: '#ffc65c' };
  const TYPES = {
    login: { label: 'Identifiant', plural: 'Identifiants', icon: 'key' },
    card: { label: 'Carte', plural: 'Cartes', icon: 'card' },
    note: { label: 'Note', plural: 'Notes', icon: 'note' },
    wifi: { label: 'Wi-Fi', plural: 'Wi-Fi', icon: 'wifi' },
  };
  const TEMPLATES = {
    card: [['Titulaire', false], ['Numéro de carte', true], ['Expiration', false], ['Code de sécurité', true], ['Code PIN', true]],
    wifi: [['Réseau (SSID)', false], ['Sécurité', false]],
  };

  /* ───────── État ───────── */
  let user = null, envelope = null, revision = 0, offline = false, key = null, items = [];
  let gen = 0, busy = false, pendingRaw = null, lastActivity = Date.now();
  let view = 'vault', filter = 'all', query = '', selectedId = null;
  const settings = Object.assign({ autolock: 15, sort: 'name', secure: true, gen: { mode: 'pw', length: 24, words: 5, upper: true, lower: true, digits: true, symbols: true, ambiguous: false } }, ls.get('veyl.settings', {}));
  const saveSettings = () => ls.set('veyl.settings', settings);

  /* ───────── Outils d'interface ───────── */
  const PALETTE = [['#a98bff', '#5a37e6'], ['#7aa8ff', '#3b4fd8'], ['#6fe0ff', '#2a7fd6'], ['#ff8fcf', '#b0399a'], ['#ffb27a', '#d8512f'], ['#7cf0c5', '#1f9a7a'], ['#c59bff', '#7a2fd0'], ['#ff8a9c', '#c22f55'], ['#9fb3ff', '#5161c9'], ['#ffd27a', '#c98a1c'], ['#8be3ff', '#5a5fe0'], ['#e3a0ff', '#8b3fd9']];
  function hue(s) { let h = 0; for (const c of String(s || '?')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }
  function avatar(x, cls) {
    const t = x.type || 'login';
    const g = PALETTE[hue(x.title || x.url || '?') % PALETTE.length];
    const style = `background:linear-gradient(140deg,${g[0]},${g[1]})`;
    const inner = t === 'login' ? esc(((x.title || x.url || '?').trim()[0] || '?').toUpperCase()) : I(TYPES[t] ? TYPES[t].icon : 'key');
    const site = t === 'login' ? (favHost(x.url) || nameLogo(x)) : '';
    const fav = site ? `<img class="fav" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(FAVICON(site))}">` : '';
    return `<span class="avatar${cls ? ' ' + cls : ''}${site && favOk.has(site) ? ' has-fav' : ''}" style="${style}">${inner}${fav}</span>`;
  }
  /* Icône du site : récupérée automatiquement à partir de l'adresse (facultative) */
  const FAVICON = h => `https://icons.duckduckgo.com/ip3/${encodeURIComponent(h)}.ico`;
  const favOk = new Set();
  /* Logo trouvé automatiquement à partir du nom (mémorisé dans la fiche : logo + logoFor) */
  function nameLogo(x) { return x.logo && x.logoFor === window.Logos.key(x.title) && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(x.logo) ? x.logo : ''; }
  let logoRun = null, logoAgain = false;
  function fillLogos() {
    if (logoRun) { logoAgain = true; return logoRun; }
    if (!key || offline) return null;
    const token = gen;
    logoRun = (async () => {
      const found = new Map();
      const todo = items.filter(x => (x.type || 'login') === 'login' && !favHost(x.url) && (x.logoFor !== window.Logos.key(x.title) || (!x.logo && (x.logoV || 1) < window.Logos.VERSION)));
      for (const x of todo) {
        if (token !== gen) return;
        try { found.set(x.id, { k: window.Logos.key(x.title), d: await window.Logos.find(x.title) }); } catch (e) { /* réseau : on réessaiera */ }
      }
      if (!found.size || token !== gen || !key || offline) return;
      const changed = [];
      const next = items.map(x => {
        const f = found.get(x.id);
        if (!f || window.Logos.key(x.title) !== f.k || (x.logoFor === f.k && (x.logo || (x.logoV || 1) >= window.Logos.VERSION))) return x;
        const y = Object.assign({}, x, { logo: f.d, logoFor: f.k, logoV: window.Logos.VERSION });
        changed.push(y);
        return y;
      });
      if (!changed.length) return;
      try { await persist(next); } catch (e) { return; /* conflit ou hors ligne : prochaine ouverture */ }
      changed.filter(y => y.logo).forEach(y => {
        document.querySelectorAll(`.item[data-id="${CSS.escape(y.id)}"] .avatar, .mini[data-go="${CSS.escape(y.id)}"] .avatar`).forEach(a => { a.outerHTML = avatar(y); });
        if (y.id === selectedId) { const a = document.querySelector('.detail-top .avatar'); if (a) a.outerHTML = avatar(y, 'xl'); }
      });
    })().finally(() => { logoRun = null; if (logoAgain) { logoAgain = false; setTimeout(fillLogos, 300); } });
    return logoRun;
  }
  function favHost(u) {
    const h = hostOf(safeUrl(u));
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h) ? h.toLowerCase() : '';
  }
  document.addEventListener('load', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('fav')) return;
    if (img.naturalWidth < 2) { img.remove(); return; }
    try { favOk.add(decodeURIComponent(new URL(img.src).pathname.slice(5, -4))); } catch (err) { }
    img.parentElement && img.parentElement.classList.add('has-fav');
  }, true);
  document.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('fav')) return;
    const n = Number(img.dataset.retry || 0);
    if (n >= 2) { img.remove(); return; }
    img.dataset.retry = n + 1;
    const src = img.src;
    setTimeout(() => { if (img.isConnected) { img.removeAttribute('src'); img.src = src + (src.includes('?') ? '&' : '?') + 'r=' + (n + 1); } }, 1500 + Math.random() * 2500 * (n + 1));
  }, true);
  function toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind === 'err' ? ' err' : '');
    el.innerHTML = `<span class="ti">${I(kind === 'err' ? 'alert' : 'check')}</span><span>${esc(text)}</span>`;
    $('toasts').append(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, kind === 'err' ? 4200 : 2600);
  }
  function setBusy(btn, on) { if (btn) { btn.classList.toggle('busy', on); btn.disabled = on; } }
  function fmtDate(t) { if (!t) return ''; try { return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function safeUrl(v) {
    if (!v) return '';
    let s = String(v).trim();
    if (!/^[a-z]+:\/\//i.test(s) && /^[\w-]+(\.[\w-]+)+/.test(s)) s = 'https://' + s;
    try { const u = new URL(s); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch (e) { return ''; }
  }
  function field(id, label, opts) {
    const o = opts || {};
    const type = o.type || 'text';
    const tag = o.textarea ? `<textarea id="${id}" placeholder=" " rows="${o.rows || 4}" maxlength="${o.max || 4000}">${esc(o.value || '')}</textarea>`
      : `<input id="${id}" type="${type}" placeholder=" " value="${esc(o.value || '')}" maxlength="${o.max || 1000}" autocomplete="${o.ac || 'off'}"${o.inputmode ? ` inputmode="${o.inputmode}"` : ''} spellcheck="false">`;
    return `<div class="field${o.pw ? ' pw' : ''}${o.mono ? ' mono' : ''}">${tag}<label for="${id}">${esc(label)}</label>${o.acts || ''}</div>`;
  }
  function bindEyes(root) {
    root.querySelectorAll('[data-eye]').forEach(b => {
      const inp = root.querySelector('#' + b.dataset.eye) || $(b.dataset.eye);
      const paint = () => { b.innerHTML = I(inp.type === 'password' ? 'eye' : 'eyeOff'); };
      paint();
      b.onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; paint(); };
    });
  }
  function meterHtml(id) { return `<div class="meter" id="${id}" data-s="-1"><i></i><i></i><i></i><i></i><i></i></div><div class="meter-label"><span id="${id}L"></span><span id="${id}B"></span></div>`; }
  function paintMeter(id, pw) {
    const m = $(id); if (!m) return;
    const s = V.strength(pw);
    m.dataset.s = pw ? s.score : -1;
    $(id + 'L').textContent = pw ? s.label : '';
    $(id + 'B').textContent = pw ? s.bits + ' bits' : '';
  }

  /* ───────── Écrans ───────── */
  let current = 'splash';
  function show(id) {
    if (current === id) return;
    const prev = $(current);
    const next = $(id);
    if (prev) { prev.classList.remove('enter'); prev.classList.add('leave'); setTimeout(() => { prev.hidden = true; prev.classList.remove('leave'); }, 330); }
    next.hidden = false;
    next.classList.remove('leave');
    void next.offsetWidth;
    next.classList.add('enter');
    current = id;
  }

  /* ───────── Connexion ───────── */
  let authMode = 'login';
  function setAuthMode(m) {
    authMode = m;
    const c = m === 'create';
    $('authTitle').textContent = c ? 'Créer un compte' : 'Connexion';
    $('authSubmit').textContent = c ? 'Créer mon compte' : 'Se connecter';
    $('authSwitchText').textContent = c ? 'Déjà un compte ?' : 'Pas encore de compte ?';
    $('authSwitch').textContent = c ? 'Se connecter' : 'Créer un compte';
    $('authConfirmWrap').hidden = !c;
    $('forgotBtn').parentElement.hidden = c;
    $('authPassword').autocomplete = c ? 'new-password' : 'current-password';
    authMsg('');
  }
  function authMsg(t, ok) { $('authMsg').textContent = t || ''; $('authMsg').classList.toggle('ok', !!ok); }
  function showAuth() {
    setAuthMode('login');
    show('auth');
    renderAuthFoot();
  }
  async function renderAuthFoot() {
    const foot = $('authFoot');
    if (P.kind !== 'web') { foot.innerHTML = ''; return; }
    foot.innerHTML = `<a class="dl" data-dl="win">${I('monitor')}Windows</a><a class="dl" data-dl="apk">${I('phone')}Android</a>`;
    foot.querySelectorAll('[data-dl]').forEach(a => { a.onclick = () => downloadApp(a.dataset.dl); });
  }
  async function downloadApp(which) {
    try {
      const rel = await P.latestRelease();
      const url = P.asset(rel, which === 'win' ? /Setup.*\.exe$/i : /\.apk$/i);
      P.openExternal(url || `https://github.com/${P.repo}/releases/latest`);
    } catch (e) { P.openExternal(`https://github.com/${P.repo}/releases/latest`); }
  }

  $('authSwitch').onclick = () => setAuthMode(authMode === 'login' ? 'create' : 'login');
  $('authForm').onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    const email = $('authEmail').value.trim(), pw = $('authPassword').value;
    if (!email || !pw) { authMsg('Saisissez votre e-mail et votre mot de passe.'); return; }
    if (authMode === 'create' && pw !== $('authConfirm').value) { authMsg('Les deux mots de passe ne correspondent pas.'); return; }
    busy = true; setBusy($('authSubmit'), true); authMsg('');
    try {
      if (authMode === 'create') await C.createEmail(email, pw); else await C.signInEmail(email, pw);
      $('authPassword').value = ''; $('authConfirm').value = '';
    } catch (err) { authMsg(C.errorMessage(err)); $('authForm').classList.add('shake'); setTimeout(() => $('authForm').classList.remove('shake'), 450); }
    finally { busy = false; setBusy($('authSubmit'), false); }
  };
  $('googleBtn').onclick = async () => {
    if (busy) return;
    busy = true; setBusy($('googleBtn'), true); authMsg('');
    try { await C.signInGoogle(); } catch (err) { if (err && err.code !== 'auth/cancelled' && err.code !== 'auth/popup-closed-by-user') authMsg(C.errorMessage(err)); }
    finally { busy = false; setBusy($('googleBtn'), false); }
  };
  $('forgotBtn').onclick = async () => {
    const email = $('authEmail').value.trim();
    if (!email) { authMsg('Saisissez d’abord votre adresse e-mail.'); $('authEmail').focus(); return; }
    try { await C.resetPassword(email); authMsg('E-mail de réinitialisation envoyé.', true); } catch (err) { authMsg(C.errorMessage(err)); }
  };

  /* ───────── Verrou ───────── */
  function lockMsg(t, ok) { $('lockMsg').textContent = t || ''; $('lockMsg').classList.toggle('ok', !!ok); }
  function shakeLock() { const w = $('lockBody'); w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake'); }

  async function goLock(opts) {
    const o = opts || {};
    show('lock');
    lockMsg('');
    $('lockId').textContent = user ? (user.email || user.name || '') : '';
    $('lockTitle').textContent = 'Coffre verrouillé';
    $('lockAlt').hidden = true;
    $('lockBody').innerHTML = '<div style="height:120px;display:grid;place-items:center"><span class="btn busy" style="background:none;border:0;width:40px"></span></div>';
    const token = ++gen;
    try {
      const r = await C.readVault();
      if (token !== gen) return;
      envelope = r.e; revision = r.r; offline = !!r.offline;
    } catch (err) {
      if (token !== gen) return;
      $('lockBody').innerHTML = `<button class="btn" id="retryBtn">${I('refresh')}Réessayer</button>`;
      $('retryBtn').onclick = () => goLock();
      lockMsg(C.errorMessage(err));
      return;
    }
    if (!envelope) return renderCreate();
    const mode = o.forceMaster ? 'master' : Q.mode(user.uid, envelope.salt);
    if (mode === 'pin') return renderPin();
    if (mode === 'bio') return renderBio(o.auto !== false);
    renderMaster();
  }

  function renderMaster() {
    $('lockTitle').textContent = 'Coffre verrouillé';
    $('lockAlt').hidden = true;
    const q = Q.mode(user.uid, envelope.salt);
    if (q !== 'master') { $('lockAlt').hidden = false; $('lockAlt').textContent = q === 'pin' ? 'Utiliser le code PIN' : 'Utiliser la biométrie'; $('lockAlt').onclick = () => (q === 'pin' ? renderPin() : renderBio(true)); }
    $('lockBody').innerHTML = `<form class="lock-form" id="masterForm">${field('masterIn', 'Mot de passe maître', { type: 'password', pw: true, ac: 'current-password', acts: '<button type="button" class="eye" data-eye="masterIn" aria-label="Afficher"></button>' })}<button class="btn primary block" id="masterGo" style="margin-top:16px">${I('unlock')}Déverrouiller</button></form>`;
    bindEyes($('lockBody'));
    setTimeout(() => $('masterIn') && $('masterIn').focus(), 350);
    $('masterForm').onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const pw = $('masterIn').value;
      if (!pw) return;
      busy = true; setBusy($('masterGo'), true); lockMsg('');
      try {
        const raw = await V.deriveRaw(pw, V.un64(envelope.salt));
        await openVault(raw, true);
      } catch (err) {
        lockMsg(err && err.name === 'OperationError' ? 'Mot de passe maître incorrect.' : C.errorMessage(err));
        shakeLock(); $('masterIn').select();
      } finally { busy = false; setBusy($('masterGo'), false); }
    };
  }

  function renderCreate() {
    $('lockTitle').textContent = 'Créez votre coffre';
    $('lockAlt').hidden = true;
    $('lockBody').innerHTML = `<form class="lock-form" id="createForm">
      ${field('newMaster', 'Mot de passe maître', { type: 'password', pw: true, ac: 'new-password', acts: '<button type="button" class="eye" data-eye="newMaster" aria-label="Afficher"></button>' })}
      ${meterHtml('cm')}
      ${field('newMaster2', 'Confirmer', { type: 'password', pw: true, ac: 'new-password', acts: '<button type="button" class="eye" data-eye="newMaster2" aria-label="Afficher"></button>' })}
      <p class="msg" style="color:var(--muted);text-align:left;margin-top:12px">Distinct de votre mot de passe de compte. Il ne peut pas être récupéré.</p>
      <button class="btn primary block" id="createGo" style="margin-top:12px">${I('shield')}Créer mon coffre</button></form>`;
    bindEyes($('lockBody'));
    $('newMaster').oninput = () => paintMeter('cm', $('newMaster').value);
    setTimeout(() => $('newMaster') && $('newMaster').focus(), 350);
    $('createForm').onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const a = $('newMaster').value, b = $('newMaster2').value;
      if (a.length < 10) { lockMsg('Au moins 10 caractères.'); shakeLock(); return; }
      if (V.strength(a).score < 2) { lockMsg('Mot de passe trop faible : ajoutez de la longueur ou des symboles.'); shakeLock(); return; }
      if (a !== b) { lockMsg('Les deux saisies ne correspondent pas.'); shakeLock(); return; }
      if (offline) { lockMsg('Connexion Internet requise pour créer le coffre.'); return; }
      busy = true; setBusy($('createGo'), true); lockMsg('');
      try {
        const salt = V.rand(16);
        const raw = await V.deriveRaw(a, salt);
        const k = await V.keyFromRaw(raw);
        const env = await V.encryptList([], k, V.b64(salt));
        revision = await C.writeVault(env, 0);
        envelope = env;
        await openVault(raw, true);
      } catch (err) { lockMsg(C.errorMessage(err)); }
      finally { busy = false; setBusy($('createGo'), false); }
    };
  }

  function renderPin() {
    const rec = Q.get(user.uid);
    const len = (rec && rec.len) || 6;
    $('lockTitle').textContent = 'Saisissez votre code';
    $('lockAlt').hidden = false; $('lockAlt').textContent = 'Utiliser le mot de passe maître'; $('lockAlt').onclick = renderMaster;
    let code = '';
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'];
    $('lockBody').innerHTML = `<div class="pin-dots" id="pinDots">${'<i></i>'.repeat(len)}</div><div class="pinpad">${keys.map(k => k === 'del' ? `<button type="button" class="fn" data-k="del" aria-label="Effacer">${I('backspace')}</button>` : k === 'bio' ? '<span></span>' : `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>`;
    const dots = () => $('pinDots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < code.length));
    const press = async k => {
      if (busy) return;
      if (k === 'del') { code = code.slice(0, -1); dots(); return; }
      if (code.length >= len) return;
      code += k; dots();
      if (code.length < len) return;
      busy = true;
      try {
        const raw = await Q.unlockPin(user.uid, code);
        await openVault(raw, false);
      } catch (err) {
        code = ''; setTimeout(dots, 250); shakeLock();
        if (err.code === 'wrong') lockMsg(`Code incorrect. ${err.left} essai${err.left > 1 ? 's' : ''} restant${err.left > 1 ? 's' : ''}.`);
        else if (err.code === 'locked') { lockMsg('Trop d’essais : code PIN désactivé.'); renderMaster(); }
        else if (err.code === 'reset' || err.code === 'stale') { lockMsg('Déverrouillage rapide réinitialisé.'); renderMaster(); }
        else lockMsg(C.errorMessage(err));
      } finally { busy = false; }
    };
    $('lockBody').querySelectorAll('[data-k]').forEach(b => { b.onclick = () => press(b.dataset.k); });
    pinKeys = e => { if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
  }
  let pinKeys = null;
  document.addEventListener('keydown', e => { if (current === 'lock' && pinKeys && $('pinDots')) pinKeys(e); });

  async function renderBio(auto) {
    const info = await P.bioInfo();
    $('lockTitle').textContent = 'Coffre verrouillé';
    $('lockAlt').hidden = false; $('lockAlt').textContent = 'Utiliser le mot de passe maître'; $('lockAlt').onclick = renderMaster;
    $('lockBody').innerHTML = `<button type="button" class="bio-btn" id="bioGo" aria-label="Déverrouiller">${I(info.icon === 'hello' ? 'hello' : 'finger')}</button><p class="bio-label">${esc(info.label)}</p>`;
    const go = async () => {
      if (busy) return;
      busy = true; lockMsg('');
      try {
        const raw = await Q.unlockBio(user.uid);
        await openVault(raw, false);
      } catch (err) {
        if (err.code === 'reset') { lockMsg('Biométrie modifiée sur l’appareil : déverrouillez avec le mot de passe maître.'); renderMaster(); }
        else if (err.code !== 'cancel') lockMsg(C.errorMessage(err));
      } finally { busy = false; }
    };
    $('bioGo').onclick = go;
    if (auto && document.visibilityState === 'visible') setTimeout(go, 380);
  }

  async function openVault(raw, fromMaster) {
    const token = gen;
    let list;
    try {
      key = await V.keyFromRaw(raw);
      list = await V.decryptList(envelope, key);
    } catch (err) {
      key = null;
      if (!fromMaster && err && err.name === 'OperationError') { Q.remove(user.uid); V.wipe(raw); renderMaster(); throw Object.assign(new Error('stale'), { code: 'stale' }); }
      V.wipe(raw);
      throw err;
    }
    if (token !== gen) { key = null; V.wipe(raw); return; }
    items = list;
    if (fromMaster) { if (pendingRaw) V.wipe(pendingRaw); pendingRaw = raw; } else V.wipe(raw);
    const orb = document.querySelector('.lock-orb'); orb.classList.add('ok'); setTimeout(() => orb.classList.remove('ok'), 700);
    lastActivity = Date.now();
    pinKeys = null;
    setTimeout(() => {
      show('shell');
      renderShell();
      setTimeout(fillLogos, 1500);
      if (fromMaster && Q.mode(user.uid, envelope.salt) === 'master' && !ls.get('veyl.onboard.' + user.uid, false)) setTimeout(() => unlockModeSheet(true), 500);
      else dropRawSoon();
    }, 260);
  }
  function dropRawSoon() { setTimeout(() => { if (pendingRaw && !document.querySelector('.sheet-host .open')) { V.wipe(pendingRaw); pendingRaw = null; } }, 1000); }

  function lock(reason) {
    if (!key && current !== 'shell') return;
    gen++;
    key = null; items = []; selectedId = null;
    if (pendingRaw) { V.wipe(pendingRaw); pendingRaw = null; }
    closeAllSheets();
    $('main').innerHTML = '';
    stopTotp();
    if (user) goLock({ auto: reason !== 'auto' }); else showAuth();
  }
  $('lockBtn').onclick = () => lock('manual');
  $('lockSignOut').onclick = signOut;
  async function signOut() {
    gen++;
    key = null; items = []; envelope = null;
    closeAllSheets();
    await C.signOut().catch(() => {});
  }

  /* Verrouillage automatique */
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(t => document.addEventListener(t, () => { lastActivity = Date.now(); }, { passive: true }));
  setInterval(() => {
    if (!key) return;
    const m = Number(settings.autolock);
    if (m > 0 && Date.now() - lastActivity > m * 60000) lock('auto');
  }, 10000);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (Number(settings.autolock) === -1 && key) setTimeout(() => { if (document.visibilityState === 'hidden') lock('auto'); }, 1500); }
    else if (key && Number(settings.autolock) > 0 && hiddenAt && Date.now() - hiddenAt > Number(settings.autolock) * 60000) lock('auto');
  });

  /* ───────── Enregistrement ───────── */
  async function persist(next) {
    if (!key) throw new Error('Coffre verrouillé');
    if (offline) throw Object.assign(new Error('Hors ligne : modifications indisponibles.'), { code: 'offline' });
    const token = gen;
    paintSync('busy');
    try {
      const env = await V.encryptList(next, key, envelope.salt);
      if (token !== gen) throw new Error('Coffre verrouillé');
      revision = await C.writeVault(env, revision);
      envelope = env; items = next;
      paintSync();
    } catch (err) {
      paintSync();
      if (err && err.code === 'conflict') await reloadRemote();
      throw err;
    }
  }
  async function reloadRemote() {
    try {
      const r = await C.readVault();
      if (!r.e) return;
      if (r.e.salt !== envelope.salt) { toast('Mot de passe maître modifié ailleurs.', 'err'); lock('manual'); return; }
      items = await V.decryptList(r.e, key);
      envelope = r.e; revision = r.r; offline = !!r.offline;
      renderMain();
    } catch (e) { /* rien */ }
  }
  async function mutate(next, okText) {
    try { await persist(next); if (okText) toast(okText); renderShell(); setTimeout(fillLogos, 200); return true; }
    catch (err) { toast(C.errorMessage(err), 'err'); return false; }
  }
  function paintSync(state) {
    const el = $('syncPill');
    if (!el) return;
    el.className = 'sync' + (state === 'busy' ? ' busy' : offline ? ' off' : '');
    el.textContent = state === 'busy' ? 'Synchronisation…' : offline ? 'Hors ligne · lecture seule' : 'Synchronisé';
  }
  window.addEventListener('online', () => { if (key && offline) reloadRemote().then(() => paintSync()); });

  /* ───────── Analyse ───────── */
  const hasPw = x => (x.type || 'login') !== 'card' && (x.type || 'login') !== 'note' && !!x.password;
  function analysis() {
    const counts = new Map();
    items.forEach(x => { if (hasPw(x)) counts.set(x.password, (counts.get(x.password) || 0) + 1); });
    const year = Date.now() - 365 * 864e5;
    const weak = [], reused = [], old = [];
    items.forEach(x => {
      if (!hasPw(x)) return;
      if (V.strength(x.password).score < 2) weak.push(x);
      if (counts.get(x.password) > 1) reused.push(x);
      if (x.updated && x.updated < year) old.push(x);
    });
    const total = items.filter(hasPw).length;
    const bad = new Set([...weak, ...reused]);
    const score = total ? Math.round(100 * (total - bad.size) / total) : 100;
    return { weak, reused, old, total, score, bad };
  }

  /* ───────── Coque ───────── */
  function navDefs() {
    const a = analysis();
    const n = t => items.filter(x => (x.type || 'login') === t).length;
    const c = cat => items.filter(x => x.category === cat).length;
    const groups = [
      [null, [['all', 'vault', 'Tous les éléments', items.length], ['fav', 'star', 'Favoris', items.filter(x => x.favorite).length]]],
      ['Types', Object.keys(TYPES).map(t => ['type:' + t, TYPES[t].icon, TYPES[t].plural, n(t)])],
      ['Catégories', CATS.map(cat => ['cat:' + cat, null, cat, c(cat)])],
      ['Outils', [['generator', 'spark', 'Générateur'], ['health', 'shield', 'Santé', a.bad.size || ''], ['settings', 'settings', 'Réglages']]],
    ];
    return groups;
  }
  function renderShell() {
    const nav = $('sideNav');
    const activeKey = view === 'vault' ? filter : view;
    nav.innerHTML = navDefs().map(([h, list]) => (h ? `<div class="nav-h">${h}</div>` : '') + list.map(([k, icon, label, count]) => {
      const lead = icon ? I(icon) : `<span class="dot" style="background:${CAT_COLORS[label]};box-shadow:0 0 10px ${CAT_COLORS[label]}"></span>`;
      return `<button class="nav-i${k === activeKey ? ' on' : ''}" data-nav="${k}" title="${esc(label)}">${lead}<span>${esc(label)}</span>${count !== undefined && count !== '' ? `<span class="n">${count}</span>` : ''}</button>`;
    }).join('')).join('');
    nav.querySelectorAll('[data-nav]').forEach(b => { b.onclick = () => navigate(b.dataset.nav); });
    const tabs = [['vault', 'vault', 'Coffre'], ['fav', 'star', 'Favoris'], ['generator', 'spark', 'Générer'], ['health', 'shield', 'Santé'], ['settings', 'settings', 'Réglages']];
    const tabActive = view === 'vault' ? (filter === 'fav' ? 'fav' : 'vault') : view;
    $('tabbar').innerHTML = tabs.map(([k, ic, l]) => `<button class="tab${k === tabActive ? ' on' : ''}" data-tab="${k}">${I(ic)}<span>${l}</span></button>`).join('');
    $('tabbar').querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => navigate(b.dataset.tab === 'vault' ? 'all' : b.dataset.tab); });
    window.Icon.hydrate($('shell'));
    paintSync();
    renderMain();
  }
  function navigate(k) {
    stopTotp();
    if (['generator', 'health', 'settings'].includes(k)) { view = k; }
    else { view = 'vault'; if (filter !== k) selectedId = mobile() ? null : selectedId; filter = k; }
    renderShell();
    const m = $('main'); if (m.firstElementChild) m.firstElementChild.scrollTop = 0;
  }
  function renderMain() {
    if (!key) return;
    if (view === 'generator') return renderGenerator();
    if (view === 'health') return renderHealth();
    if (view === 'settings') return renderSettings();
    renderVault();
  }

  /* ───────── Coffre ───────── */
  function filtered() {
    const q = query.trim().toLocaleLowerCase('fr');
    let list = items.filter(x => {
      if (filter === 'fav' && !x.favorite) return false;
      if (filter.startsWith('type:') && (x.type || 'login') !== filter.slice(5)) return false;
      if (filter.startsWith('cat:') && x.category !== filter.slice(4)) return false;
      if (!q) return true;
      return [x.title, x.username, x.url, x.notes, x.category, ...(x.customFields || []).filter(f => !f.secret).flatMap(f => [f.label, f.value])].join(' ').toLocaleLowerCase('fr').includes(q);
    });
    if (settings.sort === 'recent') list.sort((a, b) => (b.updated || 0) - (a.updated || 0));
    else list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'fr', { sensitivity: 'base' }));
    return list;
  }
  function filterTitle() {
    if (filter === 'fav') return 'Favoris';
    if (filter.startsWith('type:')) return TYPES[filter.slice(5)].plural;
    if (filter.startsWith('cat:')) return filter.slice(4);
    return 'Coffre';
  }
  function subtitle(x) {
    const t = x.type || 'login';
    if (t === 'card') { const n = (x.customFields || []).find(f => f.label === 'Numéro de carte'); return n && n.value ? '•••• ' + n.value.replace(/\s/g, '').slice(-4) : 'Carte'; }
    if (t === 'note') return (x.notes || '').split('\n')[0].slice(0, 80) || 'Note sécurisée';
    if (t === 'wifi') { const s = (x.customFields || []).find(f => f.label === 'Réseau (SSID)'); return (s && s.value) || 'Réseau Wi-Fi'; }
    return x.username || hostOf(safeUrl(x.url)) || '—';
  }
  function renderVault() {
    const main = $('main');
    let wrap = main.querySelector('.vault');
    if (!wrap) {
      const chips = [['all', 'Tous'], ...Object.keys(TYPES).map(t => ['type:' + t, TYPES[t].plural]), ...CATS.map(c => ['cat:' + c, c])];
      main.innerHTML = `<div class="vault">
        <section class="list-pane">
          <div class="list-head">
            <div class="list-title"><h1 id="vTitle"></h1><div style="display:flex;gap:2px"><button class="iconbtn" id="sortBtn" title="Trier">${I('sort')}</button><button class="iconbtn mobile-lock" id="mLock" title="Verrouiller">${I('lock')}</button></div></div>
            <div class="search">${I('search')}<input id="q" type="search" placeholder="Rechercher" autocomplete="off" spellcheck="false" value="${esc(query)}"><kbd>Ctrl K</kbd></div>
            <div class="chips" id="chips">${chips.map(([k, l]) => `<button class="chip" data-f="${k}">${esc(l)}</button>`).join('')}</div>
          </div>
          <div class="list" id="list"></div>
          <button class="fab" id="addBtn" title="Ajouter (Ctrl N)" aria-label="Ajouter">${I('plus')}</button>
        </section>
        <section class="detail-pane" id="detailPane"></section>
      </div>`;
      $('q').oninput = () => { query = $('q').value; paintList(); };
      $('addBtn').onclick = () => editor();
      $('sortBtn').onclick = () => { settings.sort = settings.sort === 'name' ? 'recent' : 'name'; saveSettings(); toast(settings.sort === 'name' ? 'Tri alphabétique' : 'Tri par date'); paintList(); };
      $('mLock').onclick = () => lock('manual');
      $('chips').querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { filter = b.dataset.f; renderShell(); }; });
    }
    $('mLock').style.display = mobile() ? '' : 'none';
    $('chips').style.display = mobile() ? '' : 'none';
    $('chips').querySelectorAll('[data-f]').forEach(b => b.classList.toggle('on', b.dataset.f === filter));
    paintList();
    paintDetail();
  }
  function paintList() {
    const list = filtered();
    $('vTitle').innerHTML = `${esc(filterTitle())}<span class="count">${list.length}</span>`;
    const el = $('list');
    if (!items.length) {
      el.innerHTML = `<div class="empty"><div class="art">${I('vault')}</div><h3>Votre coffre est prêt</h3><p>Ajoutez votre premier identifiant, une carte ou une note.</p><button class="btn primary" id="emptyAdd">${I('plus')}Ajouter</button></div>`;
      $('emptyAdd').onclick = () => editor();
      return;
    }
    if (!list.length) { el.innerHTML = `<div class="empty"><div class="art">${I('search')}</div><h3>Aucun résultat</h3></div>`; return; }
    const a = analysis();
    let html = '', last = '';
    list.forEach((x, i) => {
      if (settings.sort === 'name') {
        const L = ((x.title || '#').trim()[0] || '#').toLocaleUpperCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '');
        const g = /[A-Z]/.test(L) ? L : '#';
        if (g !== last) { html += `<div class="group-h">${g}</div>`; last = g; }
      }
      html += `<button class="item${x.id === selectedId ? ' on' : ''}" data-id="${esc(x.id)}" style="animation-delay:${Math.min(i, 14) * 18}ms">${avatar(x)}<span class="meta"><b>${esc(x.title || 'Sans nom')}</b><small>${esc(subtitle(x))}</small></span><span class="flags">${a.bad.has(x) ? `<span class="warn" title="À renforcer">${I('alert')}</span>` : ''}${x.favorite ? `<span class="fav">${I('star')}</span>` : ''}</span></button>`;
    });
    el.innerHTML = html;
    el.querySelectorAll('.item').forEach(b => { b.onclick = () => select(b.dataset.id); });
  }
  function select(id) {
    selectedId = id;
    stopTotp();
    $('list').querySelectorAll('.item').forEach(b => b.classList.toggle('on', b.dataset.id === id));
    paintDetail();
  }

  function row(label, value, o) {
    const opt = o || {};
    const id = 'r' + Math.random().toString(36).slice(2, 9);
    const masked = !!opt.secret;
    const shown = masked ? '••••••••••••' : value;
    let content;
    if (opt.link) content = `<a href="#" data-open="${esc(opt.link)}">${esc(value)}</a>`;
    else content = esc(shown);
    const acts = [];
    if (masked) acts.push(`<button class="iconbtn" data-reveal="${id}" title="Afficher">${I('eye')}</button>`);
    if (opt.link) acts.push(`<button class="iconbtn" data-open="${esc(opt.link)}" title="Ouvrir">${I('external')}</button>`);
    if (!opt.nocopy) acts.push(`<button class="iconbtn" data-copy="${id}" title="Copier">${I('copy')}</button>`);
    return { html: `<div class="f"><div class="fv"><div class="fl">${esc(label)}${opt.badge || ''}</div><div class="fx${masked ? ' secret masked' : ''}${opt.mono ? ' secret' : ''}" id="${id}">${content}</div></div><div class="fa">${acts.join('')}</div></div>`, id, value, secret: masked, label };
  }
  let totpTimer = null;
  function stopTotp() { clearInterval(totpTimer); totpTimer = null; }
  function paintDetail() {
    const pane = $('detailPane');
    if (!pane) return;
    const x = items.find(i => i.id === selectedId);
    if (!x) {
      pane.classList.remove('open');
      pane.innerHTML = `<div class="detail-empty"><div><img src="img/mark.svg" alt=""><div>Sélectionnez un élément</div></div></div>`;
      return;
    }
    const t = x.type || 'login';
    const rows = [];
    if (t === 'login') {
      if (x.username) rows.push(row('Identifiant', x.username));
      if (x.password) {
        const s = V.strength(x.password);
        const a = analysis();
        const badge = a.reused.includes(x) ? ' <span class="pill bad" style="height:19px">Réutilisé</span>' : ` <span class="pill ${s.score < 2 ? 'bad' : s.score < 3 ? 'warn' : 'ok'}" style="height:19px">${s.label}</span>`;
        rows.push(row('Mot de passe', x.password, { secret: true, badge }));
      }
      if (x.totp) rows.push({ html: `<div class="f"><div class="fv"><div class="fl">Code à usage unique</div><div class="totp"><span class="code" id="totpCode">——— ———</span><svg class="ring" viewBox="0 0 30 30"><circle class="bg" cx="15" cy="15" r="12"/><circle class="fg" id="totpRing" cx="15" cy="15" r="12" stroke-dasharray="75.4" stroke-dashoffset="0"/></svg></div></div><div class="fa"><button class="iconbtn" id="totpCopy" title="Copier">${I('copy')}</button></div></div>` });
      const href = safeUrl(x.url);
      if (x.url) rows.push(row('Site web', hostOf(href) || x.url, { link: href || '' }));
    }
    if (t === 'wifi' && x.password) rows.push(row('Mot de passe', x.password, { secret: true }));
    (x.customFields || []).forEach(f => { if (f.value) rows.push(row(f.label || 'Champ', f.value, { secret: f.secret })); });
    const notes = x.notes ? row(t === 'note' ? 'Contenu' : 'Notes', x.notes, { nocopy: t !== 'note' }) : null;
    const s = hasPw(x) ? V.strength(x.password) : null;
    pane.innerHTML = `<div class="detail" id="detail">
      <button class="btn ghost sm mobile-back" id="backBtn" style="margin:0 0 10px -8px">${I('back')}Retour</button>
      <div class="detail-top">${avatar(x, 'xl')}<div class="t"><h2>${esc(x.title || 'Sans nom')}</h2><div class="sub"><span class="pill">${I(TYPES[t].icon)}${TYPES[t].label}</span>${x.category ? `<span class="pill"><span class="dot" style="width:7px;height:7px;border-radius:50%;background:${CAT_COLORS[x.category] || '#888'}"></span>${esc(x.category)}</span>` : ''}${s && s.score >= 3 && !analysis().reused.includes(x) ? `<span class="pill ok">${I('shield')}Sécurisé</span>` : ''}</div></div>
      <div class="detail-actions"><button class="iconbtn${x.favorite ? ' on' : ''}" id="favBtn" title="Favori">${I('star')}</button><button class="iconbtn" id="editBtn" title="Modifier">${I('edit')}</button><button class="iconbtn" id="delBtn" title="Supprimer">${I('trash')}</button></div></div>
      ${rows.length ? `<div class="fields">${rows.map(r => r.html).join('')}</div>` : ''}
      ${notes ? `<div class="section-h">${t === 'note' ? 'Note' : 'Notes'}</div><div class="fields">${notes.html}</div>` : ''}
      <div class="stamp">${x.updated ? 'Modifié le ' + fmtDate(x.updated) : ''}</div>
    </div>`;
    if (mobile()) requestAnimationFrame(() => pane.classList.add('open'));
    const all = rows.concat(notes ? [notes] : []);
    pane.querySelectorAll('[data-copy]').forEach(b => {
      const r = all.find(r2 => r2.id === b.dataset.copy);
      b.onclick = () => copy(r.value, r.secret || /mot de passe|code|numéro/i.test(r.label), r.label);
    });
    pane.querySelectorAll('[data-reveal]').forEach(b => {
      const r = all.find(r2 => r2.id === b.dataset.reveal);
      const el = $(r.id);
      b.onclick = () => {
        const on = el.classList.toggle('masked');
        el.textContent = on ? '••••••••••••' : r.value;
        b.innerHTML = I(on ? 'eye' : 'eyeOff');
      };
    });
    pane.querySelectorAll('[data-open]').forEach(a => { a.onclick = e => { e.preventDefault(); if (a.dataset.open) P.openExternal(a.dataset.open); }; });
    $('favBtn').onclick = () => mutate(items.map(i => i.id === x.id ? Object.assign({}, i, { favorite: !i.favorite }) : i));
    $('editBtn').onclick = () => editor(x);
    $('delBtn').onclick = () => removeItem(x);
    $('backBtn').onclick = () => { pane.classList.remove('open'); stopTotp(); setTimeout(() => { selectedId = null; $('list').querySelectorAll('.item.on').forEach(b => b.classList.remove('on')); }, 380); };
    if (x.totp) startTotp(x.totp);
  }
  function startTotp(secret) {
    stopTotp();
    let last = '';
    const tick = async () => {
      try {
        const r = await V.totp(secret);
        const el = $('totpCode'); if (!el) { stopTotp(); return; }
        last = r.code;
        el.textContent = r.code.length === 6 ? r.code.slice(0, 3) + ' ' + r.code.slice(3) : r.code;
        $('totpRing').style.strokeDashoffset = String(75.4 * (1 - r.remaining / r.period));
      } catch (e) { const el = $('totpCode'); if (el) el.textContent = 'Clé invalide'; stopTotp(); }
    };
    tick();
    totpTimer = setInterval(tick, 1000);
    $('totpCopy').onclick = () => last && copy(last, true, 'Code');
  }
  async function copy(value, sensitive, label) {
    try { await P.copy(value, sensitive); toast((label ? label + ' copié' : 'Copié') + (sensitive ? ' · effacé dans 30 s' : '')); }
    catch (e) { toast('Copie impossible', 'err'); }
  }
  async function removeItem(x) {
    const ok = await confirmSheet(`Supprimer « ${x.title || 'Sans nom'} » ?`, 'Cette action est définitive.', 'Supprimer', true);
    if (!ok) return;
    if (await mutate(items.filter(i => i.id !== x.id), 'Élément supprimé')) { selectedId = null; $('detailPane') && $('detailPane').classList.remove('open'); renderMain(); }
  }

  /* ───────── Éditeur ───────── */
  function editor(x, presetType) {
    if (!key) return;
    if (offline) { toast('Hors ligne : modifications indisponibles.', 'err'); return; }
    const isNew = !x;
    let type = (x && x.type) || presetType || (filter.startsWith('type:') ? filter.slice(5) : 'login');
    let cat = (x && x.category) || (filter.startsWith('cat:') ? filter.slice(4) : 'Personnel');
    let fav = !!(x && x.favorite);
    const tpl = () => TEMPLATES[type] || [];
    const existing = (x && x.customFields) || [];
    const tplVals = {};
    existing.forEach(f => { tplVals[f.label] = f.value; });
    let customs = existing.filter(f => !(TEMPLATES[(x && x.type) || 'login'] || []).some(([l]) => l === f.label)).map(f => Object.assign({}, f));

    const s = sheet({ title: isNew ? 'Nouvel élément' : 'Modifier', body: '<div id="edBody"></div>', foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="edSave">${I('check')}Enregistrer</button>` });
    const body = s.el.querySelector('#edBody');

    function collectCustoms() {
      body.querySelectorAll('.custom').forEach((r, i) => { if (customs[i]) { customs[i].label = r.querySelector('.cl').value; customs[i].value = r.querySelector('.cv').value; } });
    }
    function snapshot() {
      const g = id => { const el = body.querySelector('#' + id); return el ? el.value : undefined; };
      return { title: g('edTitle'), url: g('edUrl'), username: g('edUser'), password: g('edPw'), totp: g('edTotp'), notes: g('edNotes') };
    }
    let draft = { title: (x && x.title) || '', url: (x && x.url) || '', username: (x && x.username) || '', password: (x && x.password) || '', totp: (x && x.totp) || '', notes: (x && x.notes) || '' };
    function paint() {
      const pwActs = `<div class="acts"><button type="button" class="act" id="edGen" title="Générer">${I('spark')}</button><button type="button" class="act" data-eye="edPw" aria-label="Afficher"></button></div>`;
      let html = '';
      if (isNew) html += `<div class="types">${Object.keys(TYPES).map(t => `<button type="button" class="type${t === type ? ' on' : ''}" data-type="${t}">${I(TYPES[t].icon)}${TYPES[t].label}</button>`).join('')}</div>`;
      html += field('edTitle', type === 'wifi' ? 'Nom' : type === 'card' ? 'Nom de la carte' : type === 'note' ? 'Titre' : 'Nom du site ou service', { value: draft.title, max: 100 });
      if (type === 'login') {
        html += field('edUrl', 'Adresse du site (facultatif)', { value: draft.url, type: 'url', max: 500, inputmode: 'url' });
        html += field('edUser', 'Identifiant ou e-mail', { value: draft.username, max: 250, ac: 'off' });
        html += field('edPw', 'Mot de passe', { value: draft.password, type: 'password', pw: true, mono: true, acts: pwActs }) + meterHtml('edM');
        html += field('edTotp', 'Clé 2FA (facultatif)', { value: draft.totp, max: 500, mono: true });
      }
      if (type === 'wifi') html += field('edPw', 'Mot de passe', { value: draft.password, type: 'password', pw: true, mono: true, acts: pwActs }) + meterHtml('edM');
      tpl().forEach(([label, secret], i) => {
        html += field('edT' + i, label, { value: tplVals[label] || '', type: secret ? 'password' : 'text', pw: secret, mono: secret, acts: secret ? `<button type="button" class="eye" data-eye="edT${i}" aria-label="Afficher"></button>` : '', inputmode: /Numéro|Code/.test(label) ? 'numeric' : undefined });
      });
      html += field('edNotes', type === 'note' ? 'Contenu' : 'Notes', { value: draft.notes, textarea: true, rows: type === 'note' ? 9 : 3 });
      html += `<div class="section-h" style="margin-top:18px">Catégorie</div><div class="cats">${CATS.map(c => `<button type="button" class="chip${c === cat ? ' on' : ''}" data-cat="${c}">${c}</button>`).join('')}</div>`;
      html += `<div class="section-h">Champs personnalisés</div><div id="edCustoms">${customs.map((f, i) => `<div class="custom"><input class="cl" placeholder="Nom" value="${esc(f.label)}" maxlength="80"><input class="cv" placeholder="Valeur" value="${esc(f.value)}" type="${f.secret ? 'password' : 'text'}" maxlength="2000" autocomplete="off"><div class="acts"><button type="button" class="iconbtn" data-sec="${i}" title="Masquer / afficher">${I(f.secret ? 'eyeOff' : 'eye')}</button><button type="button" class="iconbtn" data-rm="${i}" title="Retirer">${I('x')}</button></div></div>`).join('')}</div>`;
      html += `<button type="button" class="btn sm addfield" id="edAddF">${I('plus')}Ajouter un champ</button>`;
      html += `<label class="fav-toggle"><span>Favori</span><span class="switchy"><input type="checkbox" id="edFav"${fav ? ' checked' : ''}><span></span></span></label>`;
      body.innerHTML = html;
      bindEyes(body);
      body.querySelectorAll('[data-type]').forEach(b => { b.onclick = () => { draft = Object.assign(draft, snapshot()); collectCustoms(); saveTpl(); type = b.dataset.type; paint(); }; });
      body.querySelectorAll('[data-cat]').forEach(b => { b.onclick = () => { cat = b.dataset.cat; body.querySelectorAll('[data-cat]').forEach(c => c.classList.toggle('on', c === b)); }; });
      body.querySelectorAll('[data-sec]').forEach(b => { b.onclick = () => { collectCustoms(); const f = customs[+b.dataset.sec]; f.secret = !f.secret; draft = Object.assign(draft, snapshot()); saveTpl(); paint(); }; });
      body.querySelectorAll('[data-rm]').forEach(b => { b.onclick = () => { collectCustoms(); customs.splice(+b.dataset.rm, 1); draft = Object.assign(draft, snapshot()); saveTpl(); paint(); }; });
      $('edAddF').onclick = () => { collectCustoms(); if (customs.length >= 40) return; customs.push({ label: '', value: '', secret: false }); draft = Object.assign(draft, snapshot()); saveTpl(); paint(); const l = body.querySelectorAll('.custom .cl'); if (l.length) l[l.length - 1].focus(); };
      $('edFav').onchange = () => { fav = $('edFav').checked; };
      const pw = body.querySelector('#edPw');
      if (pw) {
        pw.oninput = () => paintMeter('edM', pw.value);
        paintMeter('edM', pw.value);
        $('edGen').onclick = () => { pw.value = generateFromSettings(); pw.type = 'text'; body.querySelector('[data-eye="edPw"]').innerHTML = I('eyeOff'); paintMeter('edM', pw.value); };
      }
    }
    function saveTpl() { tpl().forEach(([label], i) => { const el = body.querySelector('#edT' + i); if (el) tplVals[label] = el.value; }); }
    paint();
    setTimeout(() => { const t = body.querySelector('#edTitle'); if (t && !mobile()) t.focus(); }, 300);

    s.el.querySelector('#edSave').onclick = async () => {
      draft = Object.assign(draft, snapshot()); collectCustoms(); saveTpl();
      if (draft.totp) { try { V.parseTotp(draft.totp); } catch (e) { toast('Clé 2FA invalide', 'err'); return; } }
      const fields = tpl().map(([label, secret]) => ({ label, value: tplVals[label] || '', secret })).filter(f => f.value)
        .concat(customs.filter(f => f.value || f.label).map(f => ({ label: f.label.trim() || 'Champ', value: f.value, secret: !!f.secret })));
      const title = (draft.title || '').trim() || (type === 'login' ? hostOf(safeUrl(draft.url)) : '') || (type === 'note' ? (draft.notes || '').split('\n')[0].slice(0, 60) : '') || 'Sans nom';
      const next = {
        id: (x && x.id) || uuid(), type, title,
        url: type === 'login' ? (draft.url || '').trim() : '',
        username: type === 'login' ? (draft.username || '').trim() : '',
        password: type === 'login' || type === 'wifi' ? draft.password || '' : '',
        notes: draft.notes || '', category: cat, favorite: fav, customFields: fields, updated: Date.now(),
      };
      if (type === 'login' && draft.totp) next.totp = draft.totp.trim();
      if (type === 'login' && x && x.logoFor === window.Logos.key(title)) { next.logo = x.logo; next.logoFor = x.logoFor; if (x.logoV) next.logoV = x.logoV; }
      const btn = s.el.querySelector('#edSave');
      setBusy(btn, true);
      const list = x ? items.map(i => i.id === x.id ? next : i) : items.concat(next);
      const ok = await mutate(list, isNew ? 'Ajouté au coffre' : 'Modifications enregistrées');
      setBusy(btn, false);
      if (ok) { s.close(); selectedId = next.id; if (view !== 'vault') { view = 'vault'; renderShell(); } else paintDetail(); }
    };
  }

  /* ───────── Générateur ───────── */
  function generateFromSettings() {
    const g = settings.gen;
    return g.mode === 'phrase' ? V.passphrase(g.words) : V.generate(g);
  }
  function colorize(p) { return Array.from(p).map(c => /\d/.test(c) ? `<span class="d">${c}</span>` : /[^a-zA-Z0-9]/.test(c) ? `<span class="s">${esc(c)}</span>` : c).join(''); }
  function renderGenerator() {
    const g = settings.gen;
    $('main').innerHTML = `<div class="page"><div class="page-in">
      <h1>Générateur</h1>
      <div class="seg" id="genMode"><button data-m="pw" class="${g.mode !== 'phrase' ? 'on' : ''}">Mot de passe</button><button data-m="phrase" class="${g.mode === 'phrase' ? 'on' : ''}">Phrase secrète</button></div>
      <div class="gen-out" id="genOut" style="margin-top:16px"></div>
      ${meterHtml('genM')}
      <div class="gen-actions"><button class="btn primary" id="genCopy">${I('copy')}Copier</button><button class="btn" id="genNew">${I('refresh')}Régénérer</button></div>
      <div class="panel" id="genOpts"></div>
    </div></div>`;
    let value = '';
    const regen = () => { value = generateFromSettings(); $('genOut').innerHTML = colorize(value); paintMeter('genM', value); };
    const opts = () => {
      const box = $('genOpts');
      if (g.mode === 'phrase') {
        box.innerHTML = `<h3>Longueur</h3><div class="slider"><input type="range" id="genLen" min="3" max="10" value="${g.words}"><b id="genLenV">${g.words}</b></div><p class="hint" style="margin:0">mots</p>`;
      } else {
        const tg = (k, l) => `<label class="toggle"><span>${l}</span><span class="switchy"><input type="checkbox" data-o="${k}"${g[k] ? ' checked' : ''}><span></span></span></label>`;
        box.innerHTML = `<h3>Longueur</h3><div class="slider"><input type="range" id="genLen" min="8" max="64" value="${g.length}"><b id="genLenV">${g.length}</b></div>
          <div class="toggles" style="margin-top:14px">${tg('upper', 'Majuscules')}${tg('lower', 'Minuscules')}${tg('digits', 'Chiffres')}${tg('symbols', 'Symboles')}${tg('ambiguous', 'Caractères ambigus')}</div>`;
        box.querySelectorAll('[data-o]').forEach(c => { c.onchange = () => { g[c.dataset.o] = c.checked; if (!g.upper && !g.lower && !g.digits && !g.symbols) { g.lower = true; opts(); } saveSettings(); regen(); }; });
      }
      const r = $('genLen');
      const paintR = () => { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); $('genLenV').textContent = r.value; };
      paintR();
      r.oninput = () => { if (g.mode === 'phrase') g.words = +r.value; else g.length = +r.value; paintR(); regen(); };
      r.onchange = saveSettings;
    };
    $('genMode').querySelectorAll('[data-m]').forEach(b => { b.onclick = () => { g.mode = b.dataset.m; saveSettings(); $('genMode').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); opts(); regen(); }; });
    $('genCopy').onclick = () => copy(value, true, 'Mot de passe');
    $('genNew').onclick = regen;
    opts(); regen();
  }

  /* ───────── Santé ───────── */
  function renderHealth() {
    const a = analysis();
    const C2 = 2 * Math.PI * 64;
    const color = a.score >= 80 ? 'var(--ok)' : a.score >= 50 ? 'var(--warn)' : 'var(--bad)';
    const listOf = (arr, why) => arr.length ? `<div class="rows">${arr.map(x => `<button class="mini" data-go="${esc(x.id)}">${avatar(x)}<span class="meta"><b>${esc(x.title || 'Sans nom')}</b><small>${why(x)}</small></span>${I('chev')}</button>`).join('')}</div>` : `<p class="hint" style="margin:0">${I('check')} Rien à signaler.</p>`;
    $('main').innerHTML = `<div class="page"><div class="page-in">
      <h1>Santé du coffre</h1>
      <div class="panel score">
        <div class="gauge"><svg viewBox="0 0 150 150"><defs><linearGradient id="gaugeGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9a6ff"/><stop offset="1" stop-color="#5fc8ff"/></linearGradient></defs><circle class="bg" cx="75" cy="75" r="64"/><circle class="fg" id="gFg" cx="75" cy="75" r="64" stroke-dasharray="${C2}" stroke-dashoffset="${C2}"/></svg><div class="v"><div><b style="color:${color}">${a.score}</b><small>sur 100</small></div></div></div>
        <div class="stats">
          <button class="stat ${a.weak.length ? 'bad' : 'ok'}" data-jump="weak"><b>${a.weak.length}</b><span>Faibles</span></button>
          <button class="stat ${a.reused.length ? 'warn' : 'ok'}" data-jump="reused"><b>${a.reused.length}</b><span>Réutilisés</span></button>
          <button class="stat ${a.old.length ? 'warn' : 'ok'}" data-jump="old"><b>${a.old.length}</b><span>Anciens</span></button>
        </div>
      </div>
      <div class="panel" id="hs-weak"><h3>Mots de passe faibles</h3><p class="hint">Remplacez-les par un mot de passe généré.</p>${listOf(a.weak, x => V.strength(x.password).label)}</div>
      <div class="panel" id="hs-reused"><h3>Mots de passe réutilisés</h3><p class="hint">Un mot de passe unique par service.</p>${listOf(a.reused, x => esc(x.username || subtitle(x)))}</div>
      <div class="panel" id="hs-old"><h3>Non modifiés depuis plus d’un an</h3>${listOf(a.old, x => 'Modifié le ' + fmtDate(x.updated))}</div>
    </div></div>`;
    requestAnimationFrame(() => setTimeout(() => { const f = $('gFg'); if (f) f.style.strokeDashoffset = String(C2 * (1 - a.score / 100)); }, 60));
    $('main').querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { view = 'vault'; filter = 'all'; selectedId = b.dataset.go; renderShell(); }; });
    $('main').querySelectorAll('[data-jump]').forEach(b => { b.onclick = () => $('hs-' + b.dataset.jump).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }

  /* ───────── Réglages ───────── */
  async function renderSettings() {
    const mode = Q.mode(user.uid, envelope.salt);
    const info = await P.bioInfo();
    if (view !== 'settings' || !key) return;
    const lockOpts = [[-1, 'En quittant l’application'], [1, 'Après 1 minute'], [5, 'Après 5 minutes'], [15, 'Après 15 minutes'], [30, 'Après 30 minutes'], [60, 'Après 1 heure'], [0, 'Jamais']];
    const opt = (m, icon, title, sub, dis) => `<button class="opt${mode === m ? ' on' : ''}" data-mode="${m}"${dis ? ' disabled' : ''}><span class="oi">${I(icon)}</span><span class="ot"><b>${title}</b><small>${sub}</small></span><span class="radio"></span></button>`;
    $('main').innerHTML = `<div class="page"><div class="page-in">
      <h1>Réglages</h1>
      <div class="section-h">Déverrouillage</div>
      <div class="opts">
        ${opt('master', 'password', 'Mot de passe maître', 'Saisi à chaque ouverture')}
        ${opt('pin', 'pin', 'Code PIN', '6 chiffres, propre à cet appareil')}
        ${opt('bio', info.icon === 'hello' ? 'hello' : 'finger', esc(info.label), info.available ? esc(info.detail) : 'Indisponible sur cet appareil', !info.available && mode !== 'bio')}
      </div>
      <div class="section-h">Sécurité</div>
      <div class="panel">
        <div class="set-row"><div class="t"><b>Verrouillage automatique</b></div><select class="select" id="autolock">${lockOpts.map(([v, l]) => `<option value="${v}"${Number(settings.autolock) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        ${P.kind === 'android' ? `<div class="set-row"><div class="t"><b>Bloquer les captures d’écran</b></div><span class="switchy"><input type="checkbox" id="secureT"${settings.secure ? ' checked' : ''}><span></span></span></div>` : ''}
        <div class="set-row"><div class="t"><b>Mot de passe maître</b></div><button class="btn sm" id="chMaster">${I('key')}Changer</button></div>
      </div>
      <div class="section-h">Sauvegarde</div>
      <div class="panel">
        <div class="set-row"><div class="t"><b>Sauvegarde chiffrée</b><small>Fichier protégé par votre mot de passe maître</small></div><div class="btn-row"><button class="btn sm" id="expBtn">${I('download')}Exporter</button><button class="btn sm" id="impBtn">${I('upload')}Restaurer</button></div></div>
        <div class="set-row"><div class="t"><b>Importer depuis un navigateur</b><small>Chrome, Edge, Firefox, Bitwarden… (CSV)</small></div><button class="btn sm" id="csvBtn">${I('upload')}Importer</button></div>
      </div>
      <div class="section-h">Compte</div>
      <div class="panel"><div class="set-row"><div class="t"><b>${esc(user.email || user.name || 'Compte')}</b><small>Synchronisé sur tous vos appareils</small></div><button class="btn sm danger" id="outBtn">${I('logout')}Déconnexion</button></div></div>
      <div class="section-h">Application</div>
      <div class="panel" id="appPanel"></div>
    </div></div>`;
    $('main').querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => chooseMode(b.dataset.mode); });
    $('autolock').onchange = () => { settings.autolock = Number($('autolock').value); saveSettings(); toast('Préférence enregistrée'); };
    if ($('secureT')) $('secureT').onchange = () => { settings.secure = $('secureT').checked; saveSettings(); P.setSecure(settings.secure); };
    $('chMaster').onclick = changeMaster;
    $('expBtn').onclick = exportBackup;
    $('impBtn').onclick = () => pickFile('.json,application/json', importBackup);
    $('csvBtn').onclick = () => pickFile('.csv,text/csv', importCsv);
    $('outBtn').onclick = async () => { if (await confirmSheet('Se déconnecter ?', 'Le déverrouillage rapide de cet appareil sera désactivé.', 'Déconnexion', true)) { Q.remove(user.uid); C.forget(user.uid); signOut(); } };
    paintAppPanel();
  }
  let unUpd = null;
  function paintAppPanel() {
    const box = $('appPanel');
    if (!box) return;
    const st = P.state;
    let upd = '';
    if (P.kind !== 'web') {
      const msg = { checking: 'Recherche de mise à jour…', uptodate: 'Veyl est à jour', available: `Version ${st.version} disponible`, downloading: `Téléchargement… ${st.percent || 0} %`, ready: `Version ${st.version || ''} prête`, installing: 'Installation…', permission: 'Autorisez l’installation puis réessayez', error: st.message || 'Erreur de mise à jour' }[st.status] || '';
      const btn = st.status === 'available' || st.status === 'ready' || st.status === 'permission' ? `<button class="btn primary sm" id="updGo">${I('download')}Installer</button>` : `<button class="btn sm" id="updCheck">${I('refresh')}Vérifier</button>`;
      upd = `<div class="update-box"><div class="t"><b>${esc(msg || 'Mises à jour automatiques')}</b>${st.status === 'downloading' ? `<div class="progress"><i style="width:${st.percent || 0}%"></i></div>` : ''}</div>${btn}</div>`;
    }
    const dl = P.kind === 'web' ? `<div class="set-row"><div class="t"><b>Applications</b><small>Installez Veyl sur vos appareils</small></div><div class="btn-row"><button class="btn sm" data-dl="win">${I('monitor')}Windows</button><button class="btn sm" data-dl="apk">${I('phone')}Android</button></div></div>`
      : `<div class="set-row"><div class="t"><b>Version web</b><small>${esc(P.webUrl.replace('https://', ''))}</small></div><button class="btn sm" id="webBtn">${I('globe')}Ouvrir</button></div>`;
    box.innerHTML = `<div class="about"><img src="img/mark.svg" alt=""><div><b>Veyl</b><small>Version ${esc(window.VEYL_VERSION)} · ${{ windows: 'Windows', android: 'Android', web: 'Web' }[P.kind]}</small><small>Anciennement PrimePass</small></div></div>${upd}<div style="margin-top:8px">${dl}</div>`;
    box.querySelectorAll('[data-dl]').forEach(b => { b.onclick = () => downloadApp(b.dataset.dl); });
    if ($('webBtn')) $('webBtn').onclick = () => P.openExternal(P.webUrl);
    if ($('updCheck')) $('updCheck').onclick = () => P.check(true);
    if ($('updGo')) $('updGo').onclick = () => P.install();
  }
  P.onUpdate(st => {
    if (view === 'settings' && $('appPanel')) paintAppPanel();
    if (st.status === 'ready' && P.kind === 'windows' && !st.notified) { st.notified = true; toast(`Mise à jour ${st.version || ''} prête`); }
    if (st.status === 'available' && P.kind === 'android' && !st.manual && !st.notified) { st.notified = true; toast(`Version ${st.version} disponible · Réglages`); }
  });

  /* Mot de passe maître exigé pour les actions sensibles (sauf juste après le déverrouillage). */
  function askMaster(title) {
    return new Promise(resolve => {
      if (pendingRaw) { const r = pendingRaw.slice(); resolve(r); return; }
      let done = false;
      const s = sheet({ title, small: true, body: `<p class="lead">Confirmez avec votre mot de passe maître.</p><form id="amForm">${field('amPw', 'Mot de passe maître', { type: 'password', pw: true, ac: 'current-password', acts: '<button type="button" class="eye" data-eye="amPw" aria-label="Afficher"></button>' })}<p class="msg" id="amMsg"></p></form>`, foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="amGo">Continuer</button>`, onClose: () => { if (!done) resolve(null); } });
      bindEyes(s.el);
      setTimeout(() => s.el.querySelector('#amPw').focus(), 250);
      const go = async e => {
        if (e) e.preventDefault();
        const btn = s.el.querySelector('#amGo');
        setBusy(btn, true);
        try {
          const raw = await V.deriveRaw(s.el.querySelector('#amPw').value, V.un64(envelope.salt));
          await V.decryptList(envelope, await V.keyFromRaw(raw));
          done = true; s.close(); resolve(raw);
        } catch (err) { s.el.querySelector('#amMsg').textContent = 'Mot de passe maître incorrect.'; setBusy(btn, false); }
      };
      s.el.querySelector('#amForm').onsubmit = go;
      s.el.querySelector('#amGo').onclick = go;
    });
  }

  async function chooseMode(m, fromOnboard) {
    const currentMode = Q.mode(user.uid, envelope.salt);
    if (m === currentMode && !fromOnboard) return;
    if (m === 'master') { Q.remove(user.uid); toast('Mot de passe maître uniquement'); if (view === 'settings') renderSettings(); return true; }
    const raw = await askMaster(m === 'pin' ? 'Activer le code PIN' : 'Activer la biométrie');
    if (!raw) return false;
    try {
      if (m === 'pin') {
        const pin = await pinSetup();
        if (!pin) return false;
        await Q.enablePin(user.uid, raw, envelope.salt, pin);
        toast('Code PIN activé');
      } else {
        await Q.enableBio(user.uid, raw, envelope.salt, user.email);
        toast((await P.bioInfo()).label + ' activé');
      }
      ls.set('veyl.onboard.' + user.uid, true);
      return true;
    } catch (err) {
      if (err && err.code === 'unsupported') toast('Ce navigateur ne permet pas le déverrouillage biométrique sécurisé.', 'err');
      else if (!err || err.code !== 'cancel') toast('Activation impossible', 'err');
      return false;
    } finally {
      V.wipe(raw);
      if (view === 'settings') renderSettings();
    }
  }
  function pinSetup() {
    return new Promise(resolve => {
      let first = null, code = '', done = false;
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
      const s = sheet({ title: 'Code PIN', small: true, body: `<p class="lead" id="psLead" style="text-align:center">Choisissez 6 chiffres</p><div class="pin-dots" id="psDots">${'<i></i>'.repeat(6)}</div><div class="pinpad">${keys.map(k => k === 'del' ? `<button type="button" class="fn" data-k="del">${I('backspace')}</button>` : k ? `<button type="button" data-k="${k}">${k}</button>` : '<span></span>').join('')}</div><p class="msg" id="psMsg"></p>`, foot: '', onClose: () => { document.removeEventListener('keydown', onKey); if (!done) resolve(null); } });
      const dots = () => s.el.querySelectorAll('#psDots i').forEach((d, i) => d.classList.toggle('on', i < code.length));
      const press = k => {
        if (k === 'del') { code = code.slice(0, -1); dots(); return; }
        if (code.length >= 6) return;
        code += k; dots();
        if (code.length < 6) return;
        setTimeout(() => {
          if (!first) {
            if (/^(\d)\1{5}$/.test(code) || '0123456789'.includes(code) || '9876543210'.includes(code)) { s.el.querySelector('#psMsg').textContent = 'Code trop simple.'; code = ''; dots(); return; }
            first = code; code = ''; dots(); s.el.querySelector('#psLead').textContent = 'Confirmez le code'; s.el.querySelector('#psMsg').textContent = '';
          } else if (code === first) { done = true; s.close(); resolve(code); }
          else { first = null; code = ''; dots(); s.el.querySelector('#psLead').textContent = 'Choisissez 6 chiffres'; s.el.querySelector('#psMsg').textContent = 'Les codes ne correspondent pas.'; }
        }, 180);
      };
      const onKey = e => { if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
      document.addEventListener('keydown', onKey);
      s.el.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => press(b.dataset.k); });
    });
  }
  async function unlockModeSheet() {
    const info = await P.bioInfo();
    const s = sheet({ title: 'Déverrouillage', small: true, body: `<p class="lead">Comment souhaitez-vous ouvrir Veyl sur cet appareil ?</p><div class="opts" style="margin-top:12px">
      ${info.available ? `<button class="opt" data-m="bio"><span class="oi">${I(info.icon === 'hello' ? 'hello' : 'finger')}</span><span class="ot"><b>${esc(info.label)}</b><small>${esc(info.detail)}</small></span></button>` : ''}
      <button class="opt" data-m="pin"><span class="oi">${I('pin')}</span><span class="ot"><b>Code PIN</b><small>6 chiffres</small></span></button>
      <button class="opt" data-m="master"><span class="oi">${I('password')}</span><span class="ot"><b>Mot de passe maître</b><small>À chaque ouverture</small></span></button>
    </div>`, foot: '', onClose: () => { ls.set('veyl.onboard.' + user.uid, true); dropRawSoon(); } });
    s.el.querySelectorAll('[data-m]').forEach(b => {
      b.onclick = async () => {
        if (b.dataset.m === 'master') { s.close(); return; }
        s.el.querySelectorAll('[data-m]').forEach(x => { x.disabled = true; });
        const ok = await chooseMode(b.dataset.m, true);
        s.el.querySelectorAll('[data-m]').forEach(x => { x.disabled = false; });
        if (ok) s.close();
      };
    });
  }

  async function changeMaster() {
    if (offline) { toast('Connexion Internet requise.', 'err'); return; }
    const raw = await askMaster('Changer le mot de passe maître');
    if (!raw) return;
    V.wipe(raw);
    const s = sheet({ title: 'Nouveau mot de passe maître', small: true, body: `<form id="cmForm">${field('cmA', 'Nouveau mot de passe maître', { type: 'password', pw: true, ac: 'new-password', acts: '<button type="button" class="eye" data-eye="cmA"></button>' })}${meterHtml('cmM')}${field('cmB', 'Confirmer', { type: 'password', pw: true, ac: 'new-password', acts: '<button type="button" class="eye" data-eye="cmB"></button>' })}<p class="msg" id="cmMsg"></p></form>`, foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="cmGo">Changer</button>` });
    bindEyes(s.el);
    s.el.querySelector('#cmA').oninput = () => paintMeter('cmM', s.el.querySelector('#cmA').value);
    const go = async e => {
      if (e) e.preventDefault();
      const a = s.el.querySelector('#cmA').value, b = s.el.querySelector('#cmB').value, msg = s.el.querySelector('#cmMsg');
      if (a.length < 10 || V.strength(a).score < 2) { msg.textContent = 'Mot de passe trop faible (10 caractères minimum).'; return; }
      if (a !== b) { msg.textContent = 'Les deux saisies ne correspondent pas.'; return; }
      const btn = s.el.querySelector('#cmGo'); setBusy(btn, true);
      try {
        const salt = V.rand(16);
        const nraw = await V.deriveRaw(a, salt);
        const nkey = await V.keyFromRaw(nraw);
        V.wipe(nraw);
        const env = await V.encryptList(items, nkey, V.b64(salt));
        revision = await C.writeVault(env, revision);
        envelope = env; key = nkey;
        Q.remove(user.uid);
        s.close();
        toast('Mot de passe maître changé');
        renderSettings();
      } catch (err) { msg.textContent = C.errorMessage(err); setBusy(btn, false); }
    };
    s.el.querySelector('#cmForm').onsubmit = go;
    s.el.querySelector('#cmGo').onclick = go;
  }

  /* Sauvegardes */
  function pickFile(accept, cb) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => { const f = inp.files[0]; if (f) cb(f); };
    inp.click();
  }
  function saveFile(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function exportBackup() {
    saveFile('Veyl-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify({ format: 'PrimeVault-encrypted-backup', app: 'Veyl', envelope }, null, 2), 'application/json');
    toast('Sauvegarde chiffrée exportée');
  }
  async function importBackup(f) {
    try {
      if (f.size > 900000) throw new Error('Fichier trop volumineux');
      const b = JSON.parse(await f.text());
      if (b.format !== 'PrimeVault-encrypted-backup' || !V.valid(b.envelope)) throw new Error('Sauvegarde invalide');
      let list;
      try { list = await V.decryptList(b.envelope, key); } catch (e) {
        const pw = await promptText('Mot de passe de la sauvegarde', 'Cette sauvegarde utilise un autre mot de passe maître.');
        if (!pw) return;
        const raw = await V.deriveRaw(pw, V.un64(b.envelope.salt));
        list = await V.decryptList(b.envelope, await V.keyFromRaw(raw));
        V.wipe(raw);
      }
      await mergeOrReplace(list);
    } catch (err) { toast(err && err.name === 'OperationError' ? 'Mot de passe incorrect' : (err.message || 'Import impossible'), 'err'); }
  }
  async function mergeOrReplace(list) {
    const choice = await choiceSheet(`${list.length} élément${list.length > 1 ? 's' : ''} trouvé${list.length > 1 ? 's' : ''}`, [['merge', 'Ajouter au coffre', true], ['replace', 'Remplacer le coffre']]);
    if (!choice) return;
    let next;
    if (choice === 'replace') next = list;
    else {
      const ids = new Set(items.map(x => x.id));
      next = items.concat(list.map(x => ids.has(x.id) ? Object.assign({}, x, { id: uuid() }) : x));
    }
    if (next.length > 2000) { toast('Limite de 2000 éléments atteinte', 'err'); return; }
    await mutate(next, 'Import terminé');
  }
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === ';') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim()));
  }
  async function importCsv(f) {
    try {
      const rows = parseCsv((await f.text()).replace(/^﻿/, ''));
      if (rows.length < 2) throw new Error('Fichier vide');
      const head = rows[0].map(h => h.trim().toLowerCase());
      const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
      const ci = { title: col('name', 'title', 'nom'), url: col('url', 'login_uri', 'website', 'uri', 'site'), user: col('username', 'login_username', 'login', 'email', 'identifiant'), pw: col('password', 'login_password', 'mot de passe'), notes: col('note', 'notes', 'extra', 'comments'), totp: col('login_totp', 'totp', 'otpauth'), fav: col('favorite') };
      if (ci.pw < 0 && ci.user < 0) throw new Error('Colonnes non reconnues');
      const g = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
      const list = rows.slice(1).map(r => {
        const url = g(r, ci.url);
        const x = { id: uuid(), type: 'login', title: g(r, ci.title) || hostOf(safeUrl(url)) || 'Sans nom', url, username: g(r, ci.user), password: ci.pw >= 0 ? (r[ci.pw] || '') : '', notes: g(r, ci.notes), category: 'Personnel', favorite: g(r, ci.fav) === '1', customFields: [], updated: Date.now() };
        const t = g(r, ci.totp); if (t) x.totp = t;
        return x;
      }).filter(x => x.password || x.username);
      if (!list.length) throw new Error('Aucun identifiant trouvé');
      await mergeOrReplace(list);
      toast('Pensez à supprimer le fichier CSV, il n’est pas chiffré.');
    } catch (err) { toast(err.message || 'Import impossible', 'err'); }
  }

  /* ───────── Feuilles ───────── */
  const stack = [];
  function sheet(o) {
    const host = $('sheetHost');
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="sheet-bg"></div><div class="sheet${o.small ? ' small' : ''}" role="dialog" aria-modal="true"><div class="sheet-head"><h2>${esc(o.title)}</h2><button class="iconbtn" data-close aria-label="Fermer">${I('x')}</button></div><div class="sheet-body">${o.body}</div>${o.foot ? `<div class="sheet-foot">${o.foot}</div>` : '<div style="height:18px"></div>'}</div>`;
    host.append(wrap);
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
    let closed = false;
    const api = {
      el: wrap,
      close() {
        if (closed) return;
        closed = true;
        wrap.classList.remove('open');
        const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
        setTimeout(() => wrap.remove(), 380);
        if (o.onClose) o.onClose();
      },
    };
    wrap.querySelector('.sheet-bg').onclick = api.close;
    wrap.querySelectorAll('[data-close]').forEach(b => { b.onclick = api.close; });
    stack.push(api);
    return api;
  }
  function closeAllSheets() { stack.slice().forEach(s => s.close()); }
  function confirmSheet(title, text, okLabel, danger) {
    return new Promise(resolve => {
      let v = false;
      const s = sheet({ title, small: true, body: `<p class="lead">${esc(text)}</p>`, foot: `<button class="btn" data-close>Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cfOk">${esc(okLabel)}</button>`, onClose: () => resolve(v) });
      s.el.querySelector('#cfOk').onclick = () => { v = true; s.close(); };
    });
  }
  function choiceSheet(title, choices) {
    return new Promise(resolve => {
      let v = null;
      const s = sheet({ title, small: true, body: '', foot: choices.map(([k, l, p]) => `<button class="btn ${p ? 'primary' : ''}" data-c="${k}">${esc(l)}</button>`).join(''), onClose: () => resolve(v) });
      s.el.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => { v = b.dataset.c; s.close(); }; });
    });
  }
  function promptText(title, text) {
    return new Promise(resolve => {
      let v = null;
      const s = sheet({ title, small: true, body: `<p class="lead">${esc(text)}</p><form id="ptF">${field('ptIn', 'Mot de passe', { type: 'password', pw: true, acts: '<button type="button" class="eye" data-eye="ptIn"></button>' })}</form>`, foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="ptOk">Valider</button>`, onClose: () => resolve(v) });
      bindEyes(s.el);
      const ok = e => { if (e) e.preventDefault(); v = s.el.querySelector('#ptIn').value; s.close(); };
      s.el.querySelector('#ptF').onsubmit = ok; s.el.querySelector('#ptOk').onclick = ok;
      setTimeout(() => s.el.querySelector('#ptIn').focus(), 250);
    });
  }

  /* ───────── Clavier et bouton retour ───────── */
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      if (stack.length) { stack[stack.length - 1].close(); e.preventDefault(); return; }
      if (current === 'shell' && $('q') && document.activeElement === $('q') && $('q').value) { $('q').value = ''; query = ''; paintList(); }
      return;
    }
    if (current !== 'shell' || !key) return;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); if (view !== 'vault') navigate('all'); setTimeout(() => $('q') && $('q').focus(), 0); }
    else if (mod && e.key.toLowerCase() === 'n' && !stack.length) { e.preventDefault(); editor(); }
    else if (mod && e.key.toLowerCase() === 'l') { e.preventDefault(); lock('manual'); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && view === 'vault' && !stack.length && !/^(TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      const list = filtered(); if (!list.length) return;
      e.preventDefault();
      let i = list.findIndex(x => x.id === selectedId);
      i = e.key === 'ArrowDown' ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1);
      select(list[i].id);
      const el = $('list').querySelector(`[data-id="${CSS.escape(list[i].id)}"]`); if (el) el.scrollIntoView({ block: 'nearest' });
    }
  });
  function androidBack() {
    if (stack.length) { stack[stack.length - 1].close(); return; }
    const pane = $('detailPane');
    if (current === 'shell' && pane && pane.classList.contains('open')) { $('backBtn').click(); return; }
    if (current === 'shell' && (view !== 'vault' || filter !== 'all')) { navigate('all'); return; }
    const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (App && App.minimizeApp) App.minimizeApp();
  }
  if (P.kind === 'android') {
    const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (App) App.addListener('backButton', androidBack);
  }
  matchMedia('(max-width: 760px)').addEventListener('change', () => { if (key) renderShell(); });

  /* ───────── Démarrage ───────── */
  document.documentElement.classList.add('is-' + P.kind);
  window.Icon.hydrate(document);
  bindEyes($('authForm'));
  if (P.kind === 'android') P.setSecure(settings.secure);
  C.onUser(u => {
    const was = user && user.uid;
    user = u;
    if (!u) { gen++; key = null; items = []; envelope = null; if (current !== 'auth' && current !== 'splash') showAuth(); return; }
    if (current === 'auth' || (was && was !== u.uid)) goLock();
  });
  if (C.MOCK) window.__veylMock = { add: list => mutate(items.concat(list.map(x => Object.assign({ id: uuid(), type: 'login', title: '', url: '', username: '', password: '', notes: '', category: 'Personnel', favorite: false, customFields: [], updated: Date.now() }, x))), 'Démo') };
  (async function boot() {
    const t0 = Date.now();
    user = await C.init();
    await new Promise(r => setTimeout(r, Math.max(0, 450 - (Date.now() - t0))));
    if (user) goLock(); else showAuth();
    if (P.kind !== 'web') setTimeout(() => P.check(false), 5000);
  })();
})();
