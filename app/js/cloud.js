/* Veyl — compte et synchronisation (Firebase).
   Le coffre est stocké CHIFFRÉ dans Firestore : primevault_v1/{uid} = { payload, revision }.
   Chemin et champs inchangés depuis PrimePass : les règles Firestore existantes restent valables. */
(function () {
  'use strict';
  const CONFIG = {
    apiKey: 'AIzaSyD39GIbGoaZepVfNB1Qj33VLus_x-hR5Jg',
    authDomain: 'budget-master-pro-27c23.firebaseapp.com',
    projectId: 'budget-master-pro-27c23',
    storageBucket: 'budget-master-pro-27c23.firebasestorage.app',
    messagingSenderId: '625395489880',
    appId: '1:625395489880:web:14d8a071d7573d93dafe2d',
  };
  const COLLECTION = 'primevault_v1';
  const AUTH_PAGE = 'https://primesyntaxtiktok.github.io/PrimePass/app/auth.html';
  const PLAT = window.Platform.kind;
  const MOCK = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('mock');

  let auth = null, db = null, ready = null, user = null;
  const subs = new Set();
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* quota */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* rien */ } },
  };
  function codeErr(code, msg) { const e = new Error(msg || code); e.code = code; return e; }
  function emit() { subs.forEach(fn => { try { fn(user); } catch (e) { console.error(e); } }); }

  function init() {
    if (ready) return ready;
    ready = new Promise(resolve => {
      if (MOCK) { user = ls.get('veyl.mock.user', null); resolve(user); return; }
      if (!window.firebase) { resolve(null); return; }
      const app = firebase.initializeApp(CONFIG, 'Veyl');
      auth = app.auth();
      db = app.firestore();
      auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
      let first = true;
      auth.onAuthStateChanged(u => {
        user = u ? { uid: u.uid, email: u.email || '', name: u.displayName || '', photo: u.photoURL || '' } : null;
        if (first) { first = false; resolve(user); }
        emit();
      }, () => { if (first) { first = false; resolve(null); } });
      if (PLAT === 'web') auth.getRedirectResult().catch(() => {});
      if (PLAT === 'android') listenAndroid();
    });
    return ready;
  }

  /* ───────── Connexion ───────── */
  async function signInEmail(email, password) {
    if (MOCK) return mockSign(email);
    return (await auth.signInWithEmailAndPassword(email, password)).user;
  }
  async function createEmail(email, password) {
    if (MOCK) return mockSign(email);
    try { return (await auth.createUserWithEmailAndPassword(email, password)).user; } catch (err) {
      if (err && err.code === 'auth/email-already-in-use') {
        try { return (await auth.signInWithEmailAndPassword(email, password)).user; } catch (e2) { throw codeErr('auth/email-in-use-provider'); }
      }
      throw err;
    }
  }
  async function resetPassword(email) { if (MOCK) return; await auth.sendPasswordResetEmail(email); }
  function mockSign(email) { user = { uid: 'mock-user', email: email || 'demo@veyl.app', name: 'Démo', photo: '' }; ls.set('veyl.mock.user', user); emit(); return user; }

  let pending = null;
  function hex(n) { return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join(''); }
  async function signInGoogle() {
    if (MOCK) return mockSign('google@veyl.app');
    if (navigator.onLine === false) throw codeErr('auth/network-request-failed');
    if (PLAT === 'web') {
      const provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try { return (await auth.signInWithPopup(provider)).user; } catch (e) {
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) { await auth.signInWithRedirect(provider); return null; }
        throw e;
      }
    }
    const state = hex(16);
    if (PLAT === 'windows') {
      const r = await window.veylDesktop.signIn({ state });
      if (!r || r.state !== state || !r.idToken) throw codeErr('auth/cancelled');
      return finishExternal(r.idToken);
    }
    // Android : Google interdit la connexion dans une WebView, on passe par le navigateur du téléphone.
    ls.set('veyl.authState', state);
    if (pending) pending.reject(codeErr('auth/cancelled'));
    const p = new Promise((resolve, reject) => { pending = { resolve, reject }; });
    const n = window.Platform.native();
    if (n && n.openUrl) await n.openUrl({ url: `${AUTH_PAGE}?app=android&state=${state}` });
    else window.open(`${AUTH_PAGE}?app=android&state=${state}`, '_blank');
    return p;
  }
  function cancelGoogle() {
    if (pending) { pending.reject(codeErr('auth/cancelled')); pending = null; }
    if (PLAT === 'windows' && window.veylDesktop) window.veylDesktop.cancelSignIn();
  }
  async function finishExternal(idToken) {
    const cred = firebase.auth.GoogleAuthProvider.credential(idToken);
    return (await auth.signInWithCredential(cred)).user;
  }
  function handleAuthUrl(url) {
    if (!url || !/^veyl:\/\/auth/i.test(url)) return;
    let q;
    try { q = new URL(url.replace(/^veyl:\/\/auth\/?/i, 'https://x/auth')).searchParams; } catch (e) { return; }
    const state = ls.get('veyl.authState', null);
    const id = q.get('id');
    if (!state || q.get('state') !== state || !id) return;
    ls.del('veyl.authState');
    const waiting = pending; pending = null;
    finishExternal(id).then(u => waiting && waiting.resolve(u)).catch(e => waiting && waiting.reject(e));
  }
  function listenAndroid() {
    const App = cap('App');
    if (!App) return;
    App.addListener('appUrlOpen', ev => handleAuthUrl(ev && ev.url));
    if (App.getLaunchUrl) App.getLaunchUrl().then(r => r && handleAuthUrl(r.url)).catch(() => {});
  }
  function cap(name) { const c = window.Capacitor; return c && c.Plugins && c.Plugins[name]; }

  async function signOut() {
    if (MOCK) { ls.del('veyl.mock.user'); user = null; emit(); return; }
    if (auth) await auth.signOut();
  }

  /* ───────── Coffre distant ───────── */
  const cacheKey = uid => 'veyl.cache.' + uid;
  async function readVault() {
    if (!user) throw codeErr('auth/no-user');
    if (MOCK) { const m = ls.get('veyl.mock.vault', null); return m ? { e: JSON.parse(m.payload), r: m.revision, offline: false } : { e: null, r: 0, offline: false }; }
    try {
      const doc = await db.collection(COLLECTION).doc(user.uid).get({ source: 'server' });
      if (!doc.exists) { ls.del(cacheKey(user.uid)); return { e: null, r: 0, offline: false }; }
      const data = doc.data();
      const e = JSON.parse(data.payload);
      if (!window.Vault.valid(e)) throw codeErr('invalid', 'Coffre distant invalide');
      ls.set(cacheKey(user.uid), { payload: data.payload, revision: data.revision, t: Date.now() });
      return { e, r: data.revision, offline: false };
    } catch (err) {
      if (err && (err.code === 'permission-denied' || err.code === 'invalid')) throw err;
      const c = ls.get(cacheKey(user.uid), null);
      if (c) return { e: JSON.parse(c.payload), r: c.revision, offline: true, cachedAt: c.t };
      throw codeErr('unavailable');
    }
  }
  async function writeVault(envelope, expected) {
    if (!user) throw codeErr('auth/no-user');
    const payload = JSON.stringify(envelope);
    if (payload.length >= 800000) throw codeErr('too-big', 'Coffre trop volumineux');
    if (MOCK) {
      const m = ls.get('veyl.mock.vault', null);
      if ((m ? m.revision : 0) !== expected) throw codeErr('conflict');
      ls.set('veyl.mock.vault', { payload, revision: expected + 1 });
      return expected + 1;
    }
    const ref = db.collection(COLLECTION).doc(user.uid);
    await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const remote = snap.exists ? snap.data().revision : 0;
      if (remote !== expected) throw codeErr('conflict');
      tx.set(ref, { payload, revision: expected + 1 });
    });
    ls.set(cacheKey(user.uid), { payload, revision: expected + 1, t: Date.now() });
    return expected + 1;
  }
  function forget(uid) { ls.del(cacheKey(uid)); }

  function errorMessage(e) {
    const m = {
      'auth/invalid-email': 'Adresse e-mail invalide.',
      'auth/missing-password': 'Saisissez votre mot de passe.',
      'auth/weak-password': 'Au moins 6 caractères.',
      'auth/email-in-use-provider': 'Cette adresse utilise déjà une autre méthode. Essayez Google ou « Mot de passe oublié ».',
      'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
      'auth/invalid-login-credentials': 'E-mail ou mot de passe incorrect.',
      'auth/user-not-found': 'Aucun compte avec cette adresse.',
      'auth/wrong-password': 'E-mail ou mot de passe incorrect.',
      'auth/too-many-requests': 'Trop de tentatives. Réessayez dans quelques minutes.',
      'auth/account-exists-with-different-credential': 'Cette adresse est liée à une autre méthode de connexion.',
      'auth/popup-closed-by-user': 'Fenêtre Google fermée.',
      'auth/cancelled-popup-request': 'Connexion annulée.',
      'auth/cancelled': 'Connexion annulée.',
      'auth/popup-blocked': 'Le navigateur a bloqué la fenêtre Google.',
      'auth/network-request-failed': 'Pas de connexion Internet.',
      'permission-denied': 'Accès refusé par le serveur.',
      'unavailable': 'Serveur injoignable. Vérifiez votre connexion.',
      'conflict': 'Le coffre a été modifié sur un autre appareil. Il vient d’être rechargé.',
      'too-big': 'Coffre trop volumineux.',
    };
    return m[e && e.code] || (e && e.message) || 'Une erreur est survenue.';
  }

  window.Cloud = {
    MOCK, init, get user() { return user; },
    onUser(fn) { subs.add(fn); return () => subs.delete(fn); },
    signInEmail, createEmail, resetPassword, signInGoogle, cancelGoogle, signOut,
    readVault, writeVault, forget, errorMessage, ls,
  };
})();
