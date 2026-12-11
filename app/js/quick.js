/* Veyl — déverrouillage rapide : code PIN ou biométrie.
   La clé du coffre (256 bits) est enveloppée sur CET appareil uniquement :
   · PIN : PBKDF2(PIN) + AES-GCM, puis scellée par l'appareil (DPAPI Windows / Keystore Android) ;
   · Windows Hello : chiffrée par DPAPI, libérée seulement après vérification Windows Hello ;
   · Android : chiffrée par une clé du Keystore qui exige l'empreinte (ou le code du téléphone) ;
   · Web : clé d'accès WebAuthn avec l'extension PRF.
   Le mot de passe maître n'est jamais stocké. */
(function () {
  'use strict';
  const V = window.Vault, P = window.Platform, ls = window.Cloud.ls;
  const MAX_TRIES = 5;
  const PIN_ITER = 310000;
  const k = uid => 'veyl.quick.' + uid;

  function get(uid) { const r = ls.get(k(uid), null); return r && r.v === 1 ? r : null; }
  function put(uid, rec) { ls.set(k(uid), rec); }
  function remove(uid) {
    const r = get(uid);
    ls.del(k(uid));
    if (r && r.mode === 'bio' && P.kind === 'android') { const n = P.native(); if (n && n.bioReset) n.bioReset().catch(() => {}); }
  }
  function mode(uid, envelopeSalt) {
    const r = get(uid);
    if (!r) return 'master';
    if (envelopeSalt && r.salt !== envelopeSalt) { remove(uid); return 'master'; }
    return r.mode;
  }

  /* ───────── PIN ───────── */
  async function enablePin(uid, raw, envelopeSalt, pin) {
    const salt = V.rand(16);
    const kek = await V.stretch(pin, salt, PIN_ITER);
    const box = await V.seal(kek, raw, 'Veyl/pin');
    V.wipe(kek);
    const blob = await P.seal(JSON.stringify({ s: V.b64(salt), iv: box.iv, ct: box.ct }));
    put(uid, { v: 1, mode: 'pin', salt: envelopeSalt, len: pin.length, blob, tries: 0 });
  }
  async function unlockPin(uid, pin) {
    const r = get(uid);
    if (!r || r.mode !== 'pin') throw err('missing');
    let inner;
    try { inner = JSON.parse(await P.unseal(r.blob)); } catch (e) { remove(uid); throw err('reset'); }
    const kek = await V.stretch(pin, V.un64(inner.s), PIN_ITER);
    try {
      const raw = await V.open(kek, inner, 'Veyl/pin');
      r.tries = 0; put(uid, r);
      return raw;
    } catch (e) {
      r.tries = (r.tries || 0) + 1;
      if (r.tries >= MAX_TRIES) { remove(uid); throw err('locked'); }
      put(uid, r);
      const e2 = err('wrong'); e2.left = MAX_TRIES - r.tries; throw e2;
    } finally { V.wipe(kek); }
  }

  /* ───────── Biométrie ───────── */
  async function enableBio(uid, raw, envelopeSalt, email) {
    let blob;
    if (P.kind === 'windows') {
      const ok = await P.desktop.bio('verify', 'Activer Windows Hello pour Veyl');
      if (ok !== 'Verified') throw err('cancel');
      blob = await P.desktop.seal(V.b64(raw));
    } else if (P.kind === 'android') {
      const r = await P.native().bioEncrypt({ data: V.b64(raw), title: 'Activer le déverrouillage', subtitle: 'Confirmez votre identité' });
      blob = JSON.stringify({ iv: r.iv, ct: r.ct });
    } else {
      blob = JSON.stringify(await webEnroll(uid, raw, email));
    }
    put(uid, { v: 1, mode: 'bio', salt: envelopeSalt, blob, tries: 0 });
  }
  async function unlockBio(uid) {
    const r = get(uid);
    if (!r || r.mode !== 'bio') throw err('missing');
    try {
      if (P.kind === 'windows') {
        const ok = await P.desktop.bio('verify', 'Déverrouiller Veyl');
        if (ok !== 'Verified') throw err('cancel');
        return V.un64(await P.desktop.unseal(r.blob));
      }
      if (P.kind === 'android') {
        const box = JSON.parse(r.blob);
        try {
          const out = await P.native().bioDecrypt({ iv: box.iv, ct: box.ct, title: 'Déverrouiller Veyl', subtitle: 'Confirmez votre identité' });
          return V.un64(out.data);
        } catch (e) {
          if (e && /invalidated|KeyPermanentlyInvalidated|unrecoverable/i.test(String(e.message || e.code))) { remove(uid); throw err('reset'); }
          throw err('cancel');
        }
      }
      return await webUnlock(JSON.parse(r.blob));
    } catch (e) {
      if (e && e.code) throw e;
      if (e && e.name === 'NotAllowedError') throw err('cancel');
      throw err('cancel');
    }
  }

  /* WebAuthn + PRF : un secret dérivé de la clé d'accès sert à envelopper la clé du coffre. */
  async function webEnroll(uid, raw, email) {
    if (!window.PublicKeyCredential) throw err('unsupported');
    const prfSalt = V.rand(32);
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: V.rand(32),
      rp: { name: 'Veyl' },
      user: { id: new TextEncoder().encode(uid).slice(0, 64), name: email || 'Veyl', displayName: email || 'Veyl' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60000,
      extensions: { prf: { eval: { first: prfSalt } } },
    } });
    const ext = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
    if (!ext.prf || ext.prf.enabled === false) throw err('unsupported');
    const credId = V.b64(cred.rawId);
    let secret = ext.prf.results && ext.prf.results.first;
    if (!secret) secret = await webSecret(credId, prfSalt);
    const kek = await V.hkdf(new Uint8Array(secret), 'Veyl/webauthn');
    const box = await V.seal(kek, raw, 'Veyl/webauthn');
    V.wipe(kek);
    return { credId, prfSalt: V.b64(prfSalt), iv: box.iv, ct: box.ct };
  }
  async function webSecret(credId, prfSalt) {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: V.rand(32),
      allowCredentials: [{ type: 'public-key', id: V.un64(credId) }],
      userVerification: 'required',
      timeout: 60000,
      extensions: { prf: { eval: { first: prfSalt } } },
    } });
    const ext = a.getClientExtensionResults ? a.getClientExtensionResults() : {};
    const s = ext.prf && ext.prf.results && ext.prf.results.first;
    if (!s) throw err('unsupported');
    return s;
  }
  async function webUnlock(rec) {
    const secret = await webSecret(rec.credId, V.un64(rec.prfSalt));
    const kek = await V.hkdf(new Uint8Array(secret), 'Veyl/webauthn');
    try { return await V.open(kek, rec, 'Veyl/webauthn'); } finally { V.wipe(kek); }
  }

  function err(code) { const e = new Error(code); e.code = code; return e; }

  window.Quick = { get, mode, remove, enablePin, unlockPin, enableBio, unlockBio, MAX_TRIES };
})();
