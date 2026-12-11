/* Veyl — page passerelle de connexion Google pour les applications Windows et Android.
   Google interdit la connexion dans une fenêtre intégrée : l'application ouvre cette page dans le navigateur,
   qui renvoie le jeton Google à l'application (serveur local 127.0.0.1 sous Windows, lien veyl:// sous Android). */
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  var app = q.get('app'), state = q.get('state') || '', port = parseInt(q.get('port') || '0', 10);
  var $ = function (id) { return document.getElementById(id); };
  var valid = /^[a-f0-9]{32}$/.test(state) && (app === 'android' || (app === 'windows' && port > 1023 && port < 65536));
  if (!valid) { $('msg').textContent = 'Ouvrez cette page depuis l’application Veyl.'; $('msg').className = 'err'; $('go').hidden = true; return; }

  firebase.initializeApp({
    apiKey: 'AIzaSyD39GIbGoaZepVfNB1Qj33VLus_x-hR5Jg',
    authDomain: 'budget-master-pro-27c23.firebaseapp.com',
    projectId: 'budget-master-pro-27c23',
    appId: '1:625395489880:web:14d8a071d7573d93dafe2d'
  });
  var auth = firebase.auth();
  auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch(function () {});

  function target(idToken) {
    var qs = 'state=' + state + '&id=' + encodeURIComponent(idToken);
    if (app === 'windows') return 'http://127.0.0.1:' + port + '/cb?' + qs;
    return 'intent://auth?' + qs + '#Intent;scheme=veyl;package=com.primesyntax.veyl;end';
  }
  function deliver(res) {
    var cred = res && res.credential;
    if (!cred || !cred.idToken) return fail();
    var url = target(cred.idToken);
    $('go').hidden = true;
    $('msg').className = 'ok';
    $('msg').textContent = 'Connecté ! Retour dans Veyl…';
    $('back').href = url;
    $('back').hidden = app === 'windows';
    auth.signOut().catch(function () {});
    location.replace(url);
    if (app === 'windows') setTimeout(function () { $('msg').textContent = 'Connecté ! Vous pouvez fermer cet onglet.'; }, 1500);
  }
  function fail(e) {
    if (e && (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request')) return;
    $('msg').className = 'err';
    $('msg').textContent = 'La connexion a échoué. Réessayez.';
  }
  auth.getRedirectResult().then(function (r) { if (r && r.credential) deliver(r); }).catch(fail);
  $('go').addEventListener('click', function () {
    var provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    $('msg').className = ''; $('msg').textContent = '';
    auth.signInWithPopup(provider).then(deliver).catch(function (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return auth.signInWithRedirect(provider);
      fail(e);
    });
  });
})();
