/* Veyl — noyau cryptographique.
   Format du coffre identique à PrimePass v1 (compatibilité totale avec les coffres existants) :
   AES-GCM 256 bits, clé dérivée par PBKDF2-SHA-256 (600 000 itérations), données additionnelles « PrimeVault/v1 ». */
(function () {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const ITER = 600000;
  const AAD = enc.encode('PrimeVault/v1');
  const MAX_ITEMS = 2000;

  function b64(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function un64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
  function rand(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function wipe(u) { if (u && u.fill) u.fill(0); }

  function valid(e) {
    try {
      return !!e && e.version === 1 && e.iterations === ITER && typeof e.salt === 'string' && un64(e.salt).length === 16 &&
        typeof e.iv === 'string' && un64(e.iv).length === 12 && typeof e.data === 'string' && e.data.length < 800000;
    } catch (err) { return false; }
  }

  /* Dérive les 256 bits de clé à partir du mot de passe maître (identique à deriveKey AES-256 de PrimePass v1). */
  async function deriveRaw(password, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, 256));
  }
  function keyFromRaw(raw) { return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }

  async function encryptList(list, key, saltB64) {
    const iv = rand(12);
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, enc.encode(JSON.stringify(list)));
    return { version: 1, iterations: ITER, salt: saltB64, iv: b64(iv), data: b64(data) };
  }

  const str = v => typeof v === 'string';
  function validItem(x) {
    if (!x || !str(x.id) || !str(x.title) || !str(x.password) || !str(x.username) || !str(x.notes)) return false;
    if (x.customFields !== undefined) {
      if (!Array.isArray(x.customFields) || x.customFields.length > 50) return false;
      if (x.customFields.some(f => !f || !str(f.label) || !str(f.value) || typeof f.secret !== 'boolean')) return false;
    }
    if (x.totp !== undefined && !str(x.totp)) return false;
    if (x.type !== undefined && !str(x.type)) return false;
    return true;
  }
  async function decryptList(e, key) {
    if (!valid(e)) throw new Error('Coffre invalide');
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(e.iv), additionalData: AAD }, key, un64(e.data));
    const list = JSON.parse(dec.decode(data));
    if (!Array.isArray(list) || list.length > MAX_ITEMS || !list.every(validItem)) throw new Error('Contenu du coffre invalide');
    return list;
  }

  /* Petit chiffrement générique (enveloppe des clés de déverrouillage rapide). */
  async function seal(keyBytes, plain, aad) {
    const k = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
    const iv = rand(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, k, plain);
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function open(keyBytes, box, aad) {
    const k = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(box.iv), additionalData: enc.encode(aad) }, k, un64(box.ct)));
  }
  async function stretch(secret, salt, iterations) {
    const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, 256));
  }
  async function hkdf(ikm, info) {
    const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) }, base, 256));
  }

  /* ───────── Générateur ───────── */
  function randomIndex(n) {
    const limit = 65536 - (65536 % n);
    const buf = new Uint16Array(1);
    let v;
    do { crypto.getRandomValues(buf); v = buf[0]; } while (v >= limit);
    return v % n;
  }
  function generate(opts) {
    const o = Object.assign({ length: 24, upper: true, lower: true, digits: true, symbols: true, ambiguous: false }, opts || {});
    const sets = [];
    if (o.upper) sets.push(o.ambiguous ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : 'ABCDEFGHJKLMNPQRSTUVWXYZ');
    if (o.lower) sets.push(o.ambiguous ? 'abcdefghijklmnopqrstuvwxyz' : 'abcdefghijkmnopqrstuvwxyz');
    if (o.digits) sets.push(o.ambiguous ? '0123456789' : '23456789');
    if (o.symbols) sets.push('!@#$%&*+-=?_.:;~^');
    if (!sets.length) sets.push('abcdefghijkmnopqrstuvwxyz');
    const n = Math.max(4, Math.min(128, o.length | 0));
    const pool = sets.join('');
    const out = sets.map(s => s[randomIndex(s.length)]);
    while (out.length < n) out.push(pool[randomIndex(pool.length)]);
    for (let i = out.length - 1; i > 0; i--) { const j = randomIndex(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out.slice(0, n).join('');
  }
  const SYLL = ['ba', 'be', 'bi', 'bo', 'bu', 'ca', 'ce', 'ci', 'co', 'da', 'de', 'di', 'do', 'du', 'fa', 'fe', 'fi', 'fo', 'ga', 'ge', 'go', 'ja', 'jo', 'ka', 'ki', 'ko', 'la', 'le', 'li', 'lo', 'lu', 'ma', 'me', 'mi', 'mo', 'mu', 'na', 'ne', 'ni', 'no', 'nu', 'pa', 'pe', 'pi', 'po', 'ra', 're', 'ri', 'ro', 'ru', 'sa', 'se', 'si', 'so', 'su', 'ta', 'te', 'ti', 'to', 'tu', 'va', 've', 'vi', 'vo', 'za', 'zo'];
  function passphrase(words) {
    const n = Math.max(3, Math.min(10, words | 0));
    const parts = [];
    for (let i = 0; i < n; i++) {
      let w = '';
      const len = 2 + randomIndex(2);
      for (let j = 0; j < len; j++) w += SYLL[randomIndex(SYLL.length)];
      parts.push(i === randomIndex(n) ? w[0].toUpperCase() + w.slice(1) : w);
    }
    return parts.join('-') + '-' + (10 + randomIndex(90));
  }

  /* ───────── Robustesse ───────── */
  const COMMON = /(password|passw0rd|motdepasse|azerty|qwerty|123456|111111|abc123|iloveyou|admin|welcome|soleil|bonjour|doudou|chouchou|loulou)/i;
  function strength(p) {
    if (!p) return { score: 0, bits: 0, label: 'Vide' };
    let pool = 0;
    if (/[a-z]/.test(p)) pool += 26;
    if (/[A-Z]/.test(p)) pool += 26;
    if (/[0-9]/.test(p)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(p)) pool += 20;
    const unique = new Set(p).size;
    let bits = Math.log2(Math.max(pool, 2)) * p.length;
    if (unique < p.length / 2) bits *= 0.6;
    if (/^(.)\1+$/.test(p)) bits = 4;
    if (COMMON.test(p)) bits = Math.min(bits, 20);
    if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef)/i.test(p)) bits *= 0.75;
    const score = bits < 36 ? 0 : bits < 50 ? 1 : bits < 64 ? 2 : bits < 80 ? 3 : 4;
    return { score, bits: Math.round(bits), label: ['Très faible', 'Faible', 'Correct', 'Robuste', 'Excellent'][score] };
  }

  /* ───────── Codes à usage unique (TOTP, RFC 6238) ───────── */
  function base32(s) {
    const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const clean = String(s || '').toUpperCase().replace(/[\s=-]/g, '');
    let bits = 0, val = 0;
    const out = [];
    for (const c of clean) {
      const i = alpha.indexOf(c);
      if (i < 0) throw new Error('Clé secrète invalide');
      val = (val << 5) | i; bits += 5;
      if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
    }
    if (out.length < 8) throw new Error('Clé secrète trop courte');
    return new Uint8Array(out);
  }
  function parseTotp(input) {
    const s = String(input || '').trim();
    if (!s) return null;
    let secret = s, digits = 6, period = 30, algo = 'SHA-1';
    if (/^otpauth:\/\//i.test(s)) {
      const u = new URL(s);
      secret = u.searchParams.get('secret') || '';
      digits = parseInt(u.searchParams.get('digits') || '6', 10) || 6;
      period = parseInt(u.searchParams.get('period') || '30', 10) || 30;
      const a = (u.searchParams.get('algorithm') || 'SHA1').toUpperCase();
      algo = a === 'SHA256' ? 'SHA-256' : a === 'SHA512' ? 'SHA-512' : 'SHA-1';
    }
    return { key: base32(secret), digits: Math.min(10, Math.max(6, digits)), period: Math.min(120, Math.max(10, period)), algo };
  }
  async function totp(input, now) {
    const t = parseTotp(input);
    if (!t) return null;
    const time = Math.floor((now || Date.now()) / 1000);
    const counter = Math.floor(time / t.period);
    const msg = new ArrayBuffer(8);
    const view = new DataView(msg);
    view.setUint32(0, Math.floor(counter / 4294967296));
    view.setUint32(4, counter >>> 0);
    const k = await crypto.subtle.importKey('raw', t.key, { name: 'HMAC', hash: t.algo }, false, ['sign']);
    const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
    const off = h[h.length - 1] & 15;
    const bin = ((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
    const code = String(bin % Math.pow(10, t.digits)).padStart(t.digits, '0');
    return { code, remaining: t.period - (time % t.period), period: t.period };
  }

  window.Vault = {
    ITER, b64, un64, rand, wipe, valid, deriveRaw, keyFromRaw, encryptList, decryptList,
    seal, open, stretch, hkdf, generate, passphrase, strength, totp, parseTotp,
  };
})();
