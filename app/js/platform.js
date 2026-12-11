/* Veyl — couche plateforme : Windows (Electron), Android (Capacitor) ou Web.
   Expose le stockage scellé, la biométrie, le presse-papiers et les mises à jour. */
(function () {
  'use strict';
  const REPO = 'PrimeSyntaxTiktok/PrimePass';
  const WEB_URL = 'https://primesyntaxtiktok.github.io/PrimePass/app/';
  const cap = window.Capacitor;
  const isAndroid = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  const desktop = window.veylDesktop || null;
  const kind = desktop ? 'windows' : isAndroid ? 'android' : 'web';
  const listeners = new Set();
  let state = { status: 'idle' };
  let plugin = null;

  function native() {
    if (plugin || !isAndroid) return plugin;
    plugin = typeof cap.registerPlugin === 'function' ? cap.registerPlugin('VeylNative') : (cap.Plugins && cap.Plugins.VeylNative);
    return plugin;
  }
  function emit(patch) {
    state = Object.assign({}, state, patch);
    listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });
  }
  function cmp(a, b) {
    const pa = String(a || '0').replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    const pb = String(b || '0').replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    return 0;
  }
  async function latestRelease() {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    return r.json();
  }
  function asset(rel, re) { const a = (rel.assets || []).find(x => re.test(x.name)); return a ? a.browser_download_url : null; }

  /* ───────── Mises à jour ───────── */
  async function check(manual) {
    if (kind === 'web') return;
    emit({ status: 'checking', manual: !!manual });
    if (kind === 'windows') { try { await desktop.update('check'); } catch (e) { emit({ status: 'error', message: String(e.message || e) }); } return; }
    try {
      const rel = await latestRelease();
      const url = asset(rel, /\.apk$/i);
      if (url && cmp(rel.tag_name, window.VEYL_VERSION) > 0) emit({ status: 'available', version: rel.tag_name.replace(/^v/, ''), url, manual: !!manual });
      else emit({ status: 'uptodate', manual: !!manual });
    } catch (e) { emit({ status: 'error', message: 'GitHub injoignable', manual: !!manual }); }
  }
  async function install() {
    if (kind === 'windows') { desktop.update('install'); return; }
    const p = native();
    if (kind !== 'android' || !p || !state.url) return;
    try {
      const perm = await p.canInstall();
      if (!perm.allowed) { emit({ status: 'permission' }); await p.openInstallSettings(); return; }
      emit({ status: 'downloading', percent: 0 });
      const sub = await p.addListener('progress', ev => emit({ status: 'downloading', percent: Math.round(ev.percent || 0) }));
      await p.downloadAndInstall({ url: state.url });
      if (sub && sub.remove) sub.remove();
      emit({ status: 'installing' });
    } catch (e) { emit({ status: 'error', message: 'Téléchargement impossible' }); }
  }
  if (desktop) desktop.onUpdate(s => emit(s));

  /* ───────── Stockage scellé par l'appareil (DPAPI Windows / Android Keystore) ───────── */
  async function seal(text) {
    if (kind === 'windows') return 'w1:' + await desktop.seal(text);
    if (kind === 'android') { const r = await native().seal({ data: text }); return 'a1:' + r.data; }
    return 'p1:' + text;
  }
  async function unseal(blob) {
    const s = String(blob || '');
    if (s.startsWith('w1:')) { if (kind !== 'windows') throw new Error('foreign'); return desktop.unseal(s.slice(3)); }
    if (s.startsWith('a1:')) { if (kind !== 'android') throw new Error('foreign'); return (await native().unseal({ data: s.slice(3) })).data; }
    if (s.startsWith('p1:')) return s.slice(3);
    throw new Error('foreign');
  }

  /* ───────── Biométrie ───────── */
  async function bioInfo() {
    try {
      if (kind === 'windows') {
        const r = await desktop.bio('check');
        return { available: r === 'Available', label: 'Windows Hello', detail: 'Visage, empreinte ou code PIN Windows', icon: 'hello' };
      }
      if (kind === 'android') {
        const r = await native().bioInfo();
        return { available: !!r.available, label: r.biometric ? 'Empreinte digitale' : 'Verrouillage du téléphone', detail: r.biometric ? 'Empreinte, visage ou code du téléphone' : 'Schéma, code ou mot de passe du téléphone', icon: 'finger' };
      }
      const ok = !!(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      let prf = null;
      if (ok && PublicKeyCredential.getClientCapabilities) {
        try { const c = await PublicKeyCredential.getClientCapabilities(); if (c && 'extension:prf' in c) prf = !!c['extension:prf']; } catch (e) { /* inconnu */ }
      }
      return { available: ok && prf !== false, label: 'Clé d’accès', detail: 'Empreinte, visage ou code de l’appareil', icon: 'finger' };
    } catch (e) { return { available: false, label: 'Biométrie', detail: '', icon: 'finger' }; }
  }

  /* ───────── Presse-papiers ───────── */
  let clearTimer = null;
  async function copy(text, sensitive) {
    if (kind === 'windows') await desktop.clipboard(text);
    else if (kind === 'android' && native() && native().copy) await native().copy({ text, sensitive: !!sensitive });
    else await navigator.clipboard.writeText(text);
    clearTimeout(clearTimer);
    if (sensitive) clearTimer = setTimeout(() => clearClipboard(text), 30000);
  }
  async function clearClipboard(expected) {
    try {
      if (kind === 'windows') return desktop.clipboardClear(expected);
      if (kind === 'android' && native() && native().clearClipboard) return native().clearClipboard();
      if (document.hasFocus()) await navigator.clipboard.writeText('');
    } catch (e) { /* le navigateur peut refuser */ }
  }

  function openExternal(url) {
    if (!/^https?:\/\//i.test(url)) return;
    if (desktop) { desktop.openExternal(url); return; }
    const p = native();
    if (p && p.openUrl && /^https:/i.test(url)) { p.openUrl({ url }).catch(() => window.open(url, '_blank', 'noopener')); return; }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  window.Platform = {
    kind, repo: REPO, webUrl: WEB_URL,
    version: window.VEYL_VERSION,
    native, desktop,
    get state() { return state; },
    onUpdate(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); },
    check, install, latestRelease, asset, cmp,
    seal, unseal, bioInfo, copy, clearClipboard, openExternal,
    setSecure(on) { const p = native(); if (p && p.setSecure) p.setSecure({ on: !!on }).catch(() => {}); },
  };
})();
