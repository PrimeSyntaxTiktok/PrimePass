/* Veyl — logo automatique d'un site à partir du nom saisi (sans adresse).
   1. liste intégrée des services courants ; 2. recherche Wikidata (site officiel, P856) ;
   3. le logo n'est retenu que si son icône existe vraiment. Sinon : pas de logo. */
(function () {
  'use strict';

  const KNOWN = {
    google: 'google.com', gmail: 'gmail.com', youtube: 'youtube.com', googledrive: 'drive.google.com', googlephotos: 'photos.google.com',
    apple: 'apple.com', icloud: 'icloud.com', appleid: 'appleid.apple.com', microsoft: 'microsoft.com', outlook: 'outlook.com', hotmail: 'outlook.com',
    office: 'office.com', office365: 'office.com', onedrive: 'onedrive.live.com', xbox: 'xbox.com', skype: 'skype.com', teams: 'teams.microsoft.com',
    linkedin: 'linkedin.com', github: 'github.com', gitlab: 'gitlab.com', bitbucket: 'bitbucket.org', stackoverflow: 'stackoverflow.com',
    facebook: 'facebook.com', messenger: 'messenger.com', instagram: 'instagram.com', whatsapp: 'whatsapp.com', threads: 'threads.net',
    twitter: 'x.com', x: 'x.com', tiktok: 'tiktok.com', snapchat: 'snapchat.com', pinterest: 'pinterest.com', reddit: 'reddit.com',
    discord: 'discord.com', telegram: 'telegram.org', signal: 'signal.org', twitch: 'twitch.tv', kick: 'kick.com', bluesky: 'bsky.app', tumblr: 'tumblr.com',
    netflix: 'netflix.com', primevideo: 'primevideo.com', amazonprime: 'primevideo.com', disney: 'disneyplus.com', disneyplus: 'disneyplus.com',
    canal: 'canalplus.com', canalplus: 'canalplus.com', mycanal: 'canalplus.com', molotov: 'molotov.tv', crunchyroll: 'crunchyroll.com', adn: 'animationdigitalnetwork.com',
    paramount: 'paramountplus.com', paramountplus: 'paramountplus.com', max: 'max.com', hbomax: 'max.com', appletv: 'tv.apple.com', ocs: 'ocs.fr', salto: 'salto.fr',
    spotify: 'spotify.com', deezer: 'deezer.com', applemusic: 'music.apple.com', soundcloud: 'soundcloud.com', tidal: 'tidal.com', qobuz: 'qobuz.com',
    amazon: 'amazon.fr', ebay: 'ebay.fr', aliexpress: 'aliexpress.com', temu: 'temu.com', shein: 'shein.com', vinted: 'vinted.fr', leboncoin: 'leboncoin.fr',
    cdiscount: 'cdiscount.com', fnac: 'fnac.com', darty: 'darty.com', boulanger: 'boulanger.com', ldlc: 'ldlc.com', rakuten: 'fr.shopping.rakuten.com',
    zalando: 'zalando.fr', asos: 'asos.com', decathlon: 'decathlon.fr', ikea: 'ikea.com', leroymerlin: 'leroymerlin.fr', castorama: 'castorama.fr',
    carrefour: 'carrefour.fr', leclerc: 'e.leclerc', auchan: 'auchan.fr', lidl: 'lidl.fr', intermarche: 'intermarche.com', backmarket: 'backmarket.fr',
    paypal: 'paypal.com', lydia: 'lydia-app.com', sumeria: 'sumeria.eu', revolut: 'revolut.com', n26: 'n26.com', wise: 'wise.com', stripe: 'stripe.com',
    boursorama: 'boursorama.com', boursobank: 'boursobank.com', fortuneo: 'fortuneo.fr', hellobank: 'hellobank.fr', monabanq: 'monabanq.com', qonto: 'qonto.com',
    creditagricole: 'credit-agricole.fr', ca: 'credit-agricole.fr', bnp: 'mabanque.bnpparibas', bnpparibas: 'mabanque.bnpparibas', societegenerale: 'societegenerale.fr',
    sg: 'societegenerale.fr', lcl: 'lcl.fr', caisseepargne: 'caisse-epargne.fr', banquepopulaire: 'banquepopulaire.fr', creditmutuel: 'creditmutuel.fr',
    cic: 'cic.fr', labanquepostale: 'labanquepostale.fr', banquepostale: 'labanquepostale.fr', laposte: 'laposte.fr', shinedirect: 'shine.fr', shine: 'shine.fr',
    binance: 'binance.com', coinbase: 'coinbase.com', kraken: 'kraken.com', ledger: 'ledger.com', metamask: 'metamask.io', tradingview: 'tradingview.com',
    free: 'free.fr', freemobile: 'mobile.free.fr', freebox: 'free.fr', orange: 'orange.fr', sosh: 'sosh.fr', sfr: 'sfr.fr', redbysfr: 'red-by-sfr.fr',
    bouygues: 'bouyguestelecom.fr', bouyguestelecom: 'bouyguestelecom.fr', bbox: 'bouyguestelecom.fr', bandyou: 'bouyguestelecom.fr',
    edf: 'edf.fr', engie: 'engie.fr', totalenergies: 'totalenergies.fr', veolia: 'veolia.fr', ekwateur: 'ekwateur.fr',
    ameli: 'ameli.fr', impots: 'impots.gouv.fr', impotsgouv: 'impots.gouv.fr', caf: 'caf.fr', franceconnect: 'franceconnect.gouv.fr', ants: 'ants.gouv.fr',
    francetravail: 'francetravail.fr', poleemploi: 'francetravail.fr', urssaf: 'urssaf.fr', servicepublic: 'service-public.fr', doctolib: 'doctolib.fr', mutuelle: '',
    sncf: 'sncf-connect.com', sncfconnect: 'sncf-connect.com', ouigo: 'ouigo.com', blablacar: 'blablacar.fr', uber: 'uber.com', ubereats: 'ubereats.com',
    deliveroo: 'deliveroo.fr', justeat: 'just-eat.fr', airbnb: 'airbnb.fr', booking: 'booking.com', expedia: 'expedia.fr', tripadvisor: 'tripadvisor.fr',
    airfrance: 'airfrance.fr', easyjet: 'easyjet.com', ryanair: 'ryanair.com', trainline: 'thetrainline.com', bolt: 'bolt.eu', heetch: 'heetch.com',
    steam: 'store.steampowered.com', epicgames: 'epicgames.com', epic: 'epicgames.com', fortnite: 'fortnite.com', playstation: 'playstation.com', psn: 'playstation.com',
    nintendo: 'nintendo.com', battlenet: 'battle.net', blizzard: 'blizzard.com', riot: 'riotgames.com', riotgames: 'riotgames.com', leagueoflegends: 'leagueoflegends.com',
    valorant: 'playvalorant.com', ubisoft: 'ubisoft.com', ea: 'ea.com', rockstar: 'rockstargames.com', rockstargames: 'rockstargames.com',
    gog: 'gog.com', minecraft: 'minecraft.net', roblox: 'roblox.com', mojang: 'minecraft.net', instantgaming: 'instant-gaming.com', fivem: 'fivem.net',
    cfx: 'cfx.re', tebex: 'tebex.io', truckersmp: 'truckersmp.com', scs: 'scssoft.com', curseforge: 'curseforge.com', nexusmods: 'nexusmods.com',
    chatgpt: 'chatgpt.com', openai: 'openai.com', claude: 'claude.ai', anthropic: 'anthropic.com', gemini: 'gemini.google.com', mistral: 'mistral.ai',
    perplexity: 'perplexity.ai', midjourney: 'midjourney.com', notion: 'notion.so', trello: 'trello.com', slack: 'slack.com', zoom: 'zoom.us',
    dropbox: 'dropbox.com', canva: 'canva.com', figma: 'figma.com', adobe: 'adobe.com', wetransfer: 'wetransfer.com', evernote: 'evernote.com',
    protonmail: 'proton.me', proton: 'proton.me', yahoo: 'yahoo.com', gmx: 'gmx.fr', ovh: 'ovhcloud.com', ovhcloud: 'ovhcloud.com',
    cloudflare: 'cloudflare.com', godaddy: 'godaddy.com', ionos: 'ionos.fr', hostinger: 'hostinger.fr', vercel: 'vercel.com', netlify: 'netlify.com',
    firebase: 'firebase.google.com', aws: 'aws.amazon.com', azure: 'azure.microsoft.com', heroku: 'heroku.com', npm: 'npmjs.com', docker: 'docker.com',
    wordpress: 'wordpress.com', shopify: 'shopify.com', wix: 'wix.com', patreon: 'patreon.com', kofi: 'ko-fi.com', onlyfans: 'onlyfans.com',
    duolingo: 'duolingo.com', strava: 'strava.com', fitbit: 'fitbit.com', garmin: 'garmin.com', samsung: 'samsung.com', xiaomi: 'mi.com', huawei: 'huawei.com',
    tinder: 'tinder.com', bumble: 'bumble.com', meetic: 'meetic.fr', hinge: 'hinge.co', wikipedia: 'wikipedia.org',
  };

  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9+]+/g, ' ').trim();
  const compact = s => norm(s).replace(/[^a-z0-9]/g, '');
  const STOP = new Set(['compte', 'mon', 'ma', 'mes', 'le', 'la', 'les', 'de', 'du', 'des', 'perso', 'personnel', 'pro', 'travail', 'boulot', 'login', 'site', 'app', 'acces', 'identifiant', 'account', 'my', 'the']);
  const okDomain = d => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(d || '');
  const ICON = d => `https://icons.duckduckgo.com/ip3/${encodeURIComponent(d)}.ico`;

  function fromList(title) {
    const all = compact(title);
    if (all && KNOWN[all] !== undefined) return KNOWN[all];
    const words = norm(title).split(' ').filter(w => w && !STOP.has(w));
    const rest = words.join('');
    if (rest && KNOWN[rest] !== undefined) return KNOWN[rest];
    for (let i = 0; i < words.length; i++) {
      const pair = words[i] + (words[i + 1] || '');
      if (words[i + 1] && pair.length >= 4 && KNOWN[pair]) return KNOWN[pair];
      if (words[i].length >= 3 && KNOWN[words[i]]) return KNOWN[words[i]];
    }
    return null;
  }

  /* Requêtes Wikidata une par une, espacées, avec une nouvelle tentative si le service demande de ralentir. */
  let queue = Promise.resolve(), last = 0;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function getJson(url, ms) {
    const run = queue.then(async () => {
      for (let attempt = 0; ; attempt++) {
        const gap = 700 - (Date.now() - last);
        if (gap > 0) await wait(gap);
        last = Date.now();
        try { return await fetchJson(url, ms); }
        catch (e) { if (e.status !== 429 || attempt >= 2) throw e; await wait(4000 * (attempt + 1)); }
      }
    });
    queue = run.catch(() => {});
    return run;
  }
  async function fetchJson(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 6000);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw Object.assign(new Error('http ' + r.status), { status: r.status });
      return await r.json();
    } finally { clearTimeout(t); }
  }

  const WD = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';
  async function fromWikidata(title) {
    const q = norm(title);
    if (q.length < 2 || q.length > 60) return '';
    const res = await getJson(WD + 'action=wbsearchentities&type=item&limit=7&language=fr&uselang=fr&search=' + encodeURIComponent(title.trim()));
    const target = compact(title);
    const hits = (res.search || []).filter(h => compact(h.match && h.match.text) === target || compact(h.label) === target).slice(0, 4);
    for (const h of hits) {
      const c = await getJson(WD + 'action=wbgetclaims&property=P856&entity=' + encodeURIComponent(h.id));
      const claims = (c.claims && c.claims.P856) || [];
      const best = claims.find(x => x.rank === 'preferred') || claims.find(x => x.rank !== 'deprecated');
      const url = best && best.mainsnak && best.mainsnak.datavalue && best.mainsnak.datavalue.value;
      if (!url) continue;
      try {
        const d = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
        if (okDomain(d)) return d;
      } catch (e) { /* adresse invalide */ }
    }
    return '';
  }

  /* L'icône existe-t-elle vraiment ? */
  function iconExists(d) {
    return new Promise(resolve => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      const t = setTimeout(() => resolve(false), 8000);
      img.onload = () => { clearTimeout(t); resolve(img.naturalWidth > 1); };
      img.onerror = () => { clearTimeout(t); resolve(false); };
      img.src = ICON(d);
    });
  }

  const memo = new Map();
  /* Renvoie le domaine du logo (« netflix.com ») ou '' si rien de fiable. Rejette en cas de souci réseau (à réessayer plus tard). */
  function find(title) {
    const k = compact(title);
    if (!k) return Promise.resolve('');
    if (memo.has(k)) return memo.get(k);
    const p = (async () => {
      let d = fromList(title);
      if (d === null) d = await fromWikidata(title);
      if (!d || !okDomain(d)) return '';
      return (await iconExists(d)) ? d : '';
    })();
    memo.set(k, p);
    p.catch(() => memo.delete(k));
    return p;
  }

  window.Logos = { find, key: compact, ICON };
})();
