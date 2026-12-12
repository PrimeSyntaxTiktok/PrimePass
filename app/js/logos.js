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
    francetravail: 'francetravail.fr', poleemploi: 'francetravail.fr', urssaf: 'urssaf.fr', servicepublic: 'service-public.fr', doctolib: 'doctolib.fr',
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

  /* Services supplémentaires (jeux, création, communautés, outils, France) */
  Object.assign(KNOWN, {
    voicemod: 'voicemod.net', obs: 'obsproject.com', obsstudio: 'obsproject.com', streamlabs: 'streamlabs.com', streamelements: 'streamelements.com',
    tiktokstudio: 'tiktok.com', tiktoklive: 'tiktok.com', livestudio: 'tiktok.com', capcut: 'capcut.com', elgato: 'elgato.com', nvidia: 'nvidia.com', geforce: 'nvidia.com',
    amd: 'amd.com', intel: 'intel.com', logitech: 'logitech.com', razer: 'razer.com', corsair: 'corsair.com', steelseries: 'steelseries.com', msi: 'msi.com', asus: 'asus.com',
    trucky: 'truckyapp.com', truckyapp: 'truckyapp.com', worldoftrucks: 'worldoftrucks.com', ets2: 'eurotrucksimulator2.com', eurotruck: 'eurotrucksimulator2.com',
    topserveur: 'top-serveurs.net', topserveurs: 'top-serveurs.net', txadmin: 'fivem.net', redm: 'redm.net', gtav: 'rockstargames.com', gta: 'rockstargames.com',
    keymaster: 'keymaster.fivem.net', ragemp: 'rage.mp', altv: 'altv.mp', gtaworld: 'gta.world', zap: 'zap-hosting.com', zaphosting: 'zap-hosting.com',
    nitrado: 'nitrado.net', pterodactyl: 'pterodactyl.io', hostinger: 'hostinger.fr', oracle: 'oracle.com', replit: 'replit.com', cursor: 'cursor.com',
    copilot: 'github.com', vscode: 'code.visualstudio.com', jetbrains: 'jetbrains.com', unity: 'unity.com', unreal: 'unrealengine.com', blender: 'blender.org',
    sketchfab: 'sketchfab.com', artstation: 'artstation.com', behance: 'behance.net', dribbble: 'dribbble.com', freepik: 'freepik.com', envato: 'envato.com',
    fiverr: 'fiverr.com', upwork: 'upwork.com', malt: 'malt.fr', indeed: 'indeed.com', welcometothejungle: 'welcometothejungle.com', glassdoor: 'glassdoor.fr',
    ypareo: 'ymag.fr', ymag: 'ymag.fr', pronote: 'index-education.com', ecoledirecte: 'ecoledirecte.com', parcoursup: 'parcoursup.fr', moodle: 'moodle.org',
    onisep: 'onisep.fr', cned: 'cned.fr', openclassrooms: 'openclassrooms.com', udemy: 'udemy.com', coursera: 'coursera.org', khanacademy: 'khanacademy.org',
    epicgamesstore: 'epicgames.com', eagames: 'ea.com', eaapp: 'ea.com', ubisoftconnect: 'ubisoft.com', uplay: 'ubisoft.com', battle: 'battle.net', activision: 'activision.com',
    callofduty: 'callofduty.com', cod: 'callofduty.com', warzone: 'callofduty.com', apex: 'ea.com', rocketleague: 'rocketleague.com', fifa: 'ea.com', fc: 'ea.com',
    overwatch: 'overwatch.blizzard.com', wow: 'worldofwarcraft.blizzard.com', hearthstone: 'hearthstone.blizzard.com', genshin: 'hoyoverse.com', hoyoverse: 'hoyoverse.com',
    mihoyo: 'hoyoverse.com', supercell: 'supercell.com', clashofclans: 'supercell.com', clashroyale: 'supercell.com', brawlstars: 'supercell.com', pubg: 'pubg.com',
    freefire: 'ff.garena.com', garena: 'garena.com', mobilelegends: 'mobilelegends.com', amongus: 'innersloth.com', pokemon: 'pokemon.com', pokemongo: 'pokemongolive.com',
    nintendoswitch: 'nintendo.com', switch: 'nintendo.com', psplus: 'playstation.com', gamepass: 'xbox.com', xboxlive: 'xbox.com', microsoftstore: 'microsoft.com',
    humble: 'humblebundle.com', humblebundle: 'humblebundle.com', g2a: 'g2a.com', eneba: 'eneba.com', kinguin: 'kinguin.net', itchio: 'itch.io', itch: 'itch.io',
    gamejolt: 'gamejolt.com', faceit: 'faceit.com', esea: 'esea.net', hltv: 'hltv.org', tracker: 'tracker.gg', trackergg: 'tracker.gg', medal: 'medal.tv', outplayed: 'outplayed.tv',
    guilded: 'guilded.gg', teamspeak: 'teamspeak.com', mumble: 'mumble.info', revolt: 'revolt.chat', element: 'element.io', matrix: 'matrix.org', viber: 'viber.com', line: 'line.me',
    wechat: 'wechat.com', kakaotalk: 'kakaocorp.com', imessage: 'apple.com', facetime: 'apple.com', youtubemusic: 'music.youtube.com', youtubestudio: 'studio.youtube.com',
    googleplay: 'play.google.com', playstore: 'play.google.com', appstore: 'apps.apple.com', googlemaps: 'maps.google.com', waze: 'waze.com', googleads: 'ads.google.com',
    adsense: 'adsense.google.com', analytics: 'analytics.google.com', searchconsole: 'search.google.com', googlecloud: 'cloud.google.com', gcp: 'cloud.google.com',
    gpt: 'chatgpt.com', bing: 'bing.com', copilotmicrosoft: 'copilot.microsoft.com', grok: 'grok.com', deepseek: 'deepseek.com', huggingface: 'huggingface.co',
    elevenlabs: 'elevenlabs.io', suno: 'suno.com', runway: 'runwayml.com', leonardo: 'leonardo.ai', ideogram: 'ideogram.ai', heygen: 'heygen.com', kling: 'klingai.com',
    lovable: 'lovable.dev', bolt: 'bolt.new', supabase: 'supabase.com', mongodb: 'mongodb.com', railway: 'railway.app', render: 'render.com', digitalocean: 'digitalocean.com',
    namecheap: 'namecheap.com', gandi: 'gandi.net', o2switch: 'o2switch.fr', infomaniak: 'infomaniak.com', scaleway: 'scaleway.com', hetzner: 'hetzner.com', contabo: 'contabo.com',
    mailchimp: 'mailchimp.com', brevo: 'brevo.com', sendinblue: 'brevo.com', hubspot: 'hubspot.com', salesforce: 'salesforce.com', zapier: 'zapier.com', make: 'make.com',
    airtable: 'airtable.com', clickup: 'clickup.com', asana: 'asana.com', monday: 'monday.com', jira: 'atlassian.com', confluence: 'atlassian.com', atlassian: 'atlassian.com',
    miro: 'miro.com', calendly: 'calendly.com', typeform: 'typeform.com', googleforms: 'forms.google.com', docusign: 'docusign.com', yousign: 'yousign.com',
    bitwarden: 'bitwarden.com', lastpass: 'lastpass.com', onepassword: '1password.com', dashlane: 'dashlane.com', nordvpn: 'nordvpn.com', nordpass: 'nordpass.com',
    expressvpn: 'expressvpn.com', surfshark: 'surfshark.com', protonvpn: 'protonvpn.com', cyberghost: 'cyberghostvpn.com', mullvad: 'mullvad.net', authy: 'authy.com',
    googleauthenticator: 'google.com', microsoftauthenticator: 'microsoft.com', malwarebytes: 'malwarebytes.com', avast: 'avast.com', norton: 'norton.com', kaspersky: 'kaspersky.com',
    bitdefender: 'bitdefender.com', mcafee: 'mcafee.com', cdkeys: 'cdkeys.com', mega: 'mega.io', mediafire: 'mediafire.com', pcloud: 'pcloud.com', boxnet: 'box.com',
    imgur: 'imgur.com', gyazo: 'gyazo.com', lightshot: 'prnt.sc', flickr: 'flickr.com', vimeo: 'vimeo.com', dailymotion: 'dailymotion.com', rumble: 'rumble.com', trovo: 'trovo.live',
    linktree: 'linktr.ee', beacons: 'beacons.ai', tipeee: 'tipeee.com', streamlabscharity: 'streamlabs.com', buymeacoffee: 'buymeacoffee.com', gumroad: 'gumroad.com', payhip: 'payhip.com',
    etsy: 'etsy.com', wish: 'wish.com', alibaba: 'alibaba.com', banggood: 'banggood.com', gearbest: 'gearbest.com', manomano: 'manomano.fr', conforama: 'conforama.fr', but: 'but.fr',
    maisonsdumonde: 'maisonsdumonde.com', sephora: 'sephora.fr', nocibe: 'nocibe.fr', yvesrocher: 'yves-rocher.fr', nike: 'nike.com', adidas: 'adidas.fr', puma: 'puma.com',
    jdsports: 'jdsports.fr', footlocker: 'footlocker.fr', courir: 'courir.com', snipes: 'snipes.com', zara: 'zara.com', hm: 'hm.com', uniqlo: 'uniqlo.com', kiabi: 'kiabi.com',
    celio: 'celio.com', jules: 'jules.com', laredoute: 'laredoute.fr', veepee: 'veepee.fr', showroomprive: 'showroomprive.com', micromania: 'micromania.fr', grosbill: 'grosbill.com',
    topachat: 'topachat.com', materielnet: 'materiel.net', rueducommerce: 'rueducommerce.fr', samsungaccount: 'samsung.com', oneplus: 'oneplus.com', oppo: 'oppo.com',
    mcdonalds: 'mcdonalds.fr', mcdo: 'mcdonalds.fr', burgerking: 'burgerking.fr', kfc: 'kfc.fr', dominos: 'dominos.fr', pizzahut: 'pizzahut.fr', starbucks: 'starbucks.fr', subway: 'subway.com',
    toogoodtogo: 'toogoodtogo.com', marmiton: 'marmiton.org', quitoque: 'quitoque.fr', hellofresh: 'hellofresh.fr', picard: 'picard.fr', monoprix: 'monoprix.fr', franprix: 'franprix.fr',
    casino: 'groupe-casino.fr', systemeu: 'magasins-u.com', coursesu: 'coursesu.com', leclercdrive: 'leclercdrive.fr', chronodrive: 'chronodrive.com',
    tcl: 'tcl.fr', ratp: 'ratp.fr', navigo: 'iledefrance-mobilites.fr', idfm: 'iledefrance-mobilites.fr', tisseo: 'tisseo.fr', flixbus: 'flixbus.fr', blablacarbus: 'blablacar.fr',
    lime: 'li.me', dott: 'ridedott.com', getaround: 'getaround.com', leasys: 'leasys.com', hertz: 'hertz.fr', europcar: 'europcar.fr', sixt: 'sixt.fr', avis: 'avis.fr',
    autoplus: 'autoplus.fr', lacentrale: 'lacentrale.fr', aramisauto: 'aramisauto.com', norauto: 'norauto.fr', feuvert: 'feuvert.fr', midas: 'midas.fr', speedy: 'speedy.fr',
    axa: 'axa.fr', maif: 'maif.fr', macif: 'macif.fr', matmut: 'matmut.fr', groupama: 'groupama.fr', allianz: 'allianz.fr', mma: 'mma.fr', gmf: 'gmf.fr', maaf: 'maaf.fr',
    directassurance: 'direct-assurance.fr', alan: 'alan.com', harmoniemutuelle: 'harmonie-mutuelle.fr', mgen: 'mgen.fr', malakoff: 'malakoffhumanis.com', ag2r: 'ag2rlamondiale.fr',
    msa: 'msa.fr', cpam: 'ameli.fr', mutuelleameli: 'ameli.fr', carsat: 'carsat.fr', lassuranceretraite: 'lassuranceretraite.fr', agirc: 'agirc-arrco.fr', moncompteformation: 'moncompteformation.gouv.fr',
    cpf: 'moncompteformation.gouv.fr', mesdemarches: 'service-public.fr', laposteidentite: 'lidentitenumerique.laposte.fr', identitenumerique: 'lidentitenumerique.laposte.fr',
    antai: 'antai.gouv.fr', permis: 'ants.gouv.fr', crous: 'crous.fr', messervices: 'messervices.etudiant.gouv.fr', etudiant: 'etudiant.gouv.fr',
    leboncoinpro: 'leboncoin.fr', seloger: 'seloger.com', pap: 'pap.fr', logicimmo: 'logic-immo.com', bienici: 'bienici.com', airbnbhost: 'airbnb.fr', abritel: 'abritel.fr',
    trivago: 'trivago.fr', kayak: 'kayak.fr', skyscanner: 'skyscanner.fr', opodo: 'opodo.fr', edreams: 'edreams.fr', lastminute: 'lastminute.com', accor: 'all.accor.com', ibis: 'all.accor.com',
    sncfmax: 'sncf-connect.com', tgvmax: 'sncf-connect.com', transavia: 'transavia.com', vueling: 'vueling.com', volotea: 'volotea.com', lufthansa: 'lufthansa.com', emirates: 'emirates.com',
  });

  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/[^a-z0-9+]+/g, ' ').trim();
  const compact = s => norm(s).replace(/[^a-z0-9]/g, '');
  const STOP = new Set(['compte', 'comptes', 'mon', 'ma', 'mes', 'le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'et', 'en', 'sur', 'pour', 'perso', 'personnel', 'personnelle',
    'pro', 'professionnel', 'travail', 'boulot', 'login', 'site', 'app', 'appli', 'application', 'acces', 'identifiant', 'identifiants', 'id', 'account', 'my', 'the', 'officiel',
    'web', 'principal', 'secondaire', 'main', 'alt', 'old', 'new', 'nouveau', 'ancien', 'bis', 'backup', 'test', 'mdp', 'password']);
  const okDomain = d => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(d || '');
  const ICON = d => `https://icons.duckduckgo.com/ip3/${encodeURIComponent(d)}.ico`;
  Object.assign(KNOWN, { insta: 'instagram.com', ig: 'instagram.com', fb: 'facebook.com', yt: 'youtube.com', lol: 'leagueoflegends.com', banquepop: 'banquepopulaire.fr',
    bp: 'banquepopulaire.fr', creditag: 'credit-agricole.fr', ms: 'microsoft.com', msn: 'microsoft.com', live: 'outlook.com', snap: 'snapchat.com', tw: 'x.com', ttv: 'twitch.tv',
    dsc: 'discord.com', dc: 'discord.com', ps: 'playstation.com', ps4: 'playstation.com', ps5: 'playstation.com', mc: 'minecraft.net', rl: 'rocketleague.com', cs2: 'counter-strike.net',
    csgo: 'counter-strike.net', counterstrike: 'counter-strike.net', amazonfr: 'amazon.fr', lbc: 'leboncoin.fr', bnpp: 'mabanque.bnpparibas' });
  /* Noms trop courants pour être reconnus au milieu d'une phrase : seulement s'ils sont tout le nom. */
  const AMBIG = new Set(['but', 'line', 'make', 'switch', 'element', 'matrix', 'tracker', 'medal', 'render', 'lime', 'casino', 'monday', 'unity', 'cursor', 'mega',
    'apex', 'bolt', 'max', 'signal', 'zap', 'kick', 'hinge', 'notion', 'claude', 'office', 'teams', 'threads', 'messenger', 'gemini', 'mistral', 'wish', 'revolt', 'malt',
    'fc', 'cod', 'wow', 'gta', 'ea', 'hm', 'tcl', 'msa', 'pap', 'mma', 'gmf', 'gpt', 'sg', 'ca', 'x', 'live', 'snap', 'bp', 'ms', 'ps', 'mc', 'rl', 'dc', 'tw', 'drive', 'analytics', 'copilot', 'runway', 'leonardo', 'suno', 'midjourney',
    'avis', 'direct', 'speedy', 'midas', 'jules', 'celio', 'subway', 'line', 'origin', 'bing', 'grok', 'battle', 'itch', 'cpf', 'cpam', 'msi', 'amd', 'intel', 'oracle']);
  const KEYS = Object.keys(KNOWN).filter(k => KNOWN[k] && k.length >= 5 && !AMBIG.has(k));

  /* Mots utiles d'un nom : sans parenthèses, numéros, mots génériques (« Steam 2 (alexi) » → steam). */
  function words(title) {
    return norm(title).split(' ').filter(w => w && !STOP.has(w) && !/^\d+$/.test(w)).map(w => w.replace(/(\D)\d{1,2}$/, '$1'));
  }

  /* Distance d'édition (avec inversion de deux lettres : « vociemod » ≈ « voicemod »). */
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const d = [];
    for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      let rowMin = Infinity;
      for (let j = 1; j <= b.length; j++) {
        const c = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2][j - 2] + 1);
        d[i][j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
    }
    return d[a.length][b.length];
  }
  const tolerance = n => n >= 9 ? 2 : n >= 5 ? 1 : 0;
  function fuzzy(w) {
    const max = tolerance(w.length);
    if (!max) return null;
    let best = null, bestD = max + 1;
    for (const k of KEYS) {
      if (k[0] !== w[0] && k[1] !== w[1]) continue;
      const v = dist(w, k, Math.min(max, tolerance(k.length)));
      if (v < bestD) { bestD = v; best = k; }
    }
    return best && bestD <= Math.min(max, tolerance(best.length)) ? KNOWN[best] : null;
  }

  function fromList(title) {
    const ws = words(title);
    if (!ws.length) return null;
    const all = ws.join('');
    const has = k => k && Object.prototype.hasOwnProperty.call(KNOWN, k);
    if (has(compact(title))) return KNOWN[compact(title)] || null;
    if (has(all)) return KNOWN[all] || null;
    if (ws.length === 1 && ws[0].length < 3 && KNOWN[ws[0]]) return KNOWN[ws[0]];   // « X (1) » → x.com
    // groupes de 3 puis 2 mots collés (« banque populaire », « epic games store »), puis mots seuls
    for (const n of [3, 2]) for (let i = 0; i + n <= ws.length; i++) { const k = ws.slice(i, i + n).join(''); if (KNOWN[k]) return KNOWN[k]; }
    for (const w of ws) if (w.length >= 3 && KNOWN[w] && (ws.length === 1 || !AMBIG.has(w))) return KNOWN[w];
    // fautes de frappe : nom entier puis chaque mot
    const f = fuzzy(all) || ws.map(fuzzy).find(Boolean);
    return f || null;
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
    const t = setTimeout(() => ctl.abort(), ms || 8000);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw Object.assign(new Error('http ' + r.status), { status: r.status });
      return await r.json();
    } finally { clearTimeout(t); }
  }

  const WD = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';
  async function officialSite(id) {
    const c = await getJson(WD + 'action=wbgetclaims&property=P856&entity=' + encodeURIComponent(id));
    const claims = (c.claims && c.claims.P856) || [];
    const best = claims.find(x => x.rank === 'preferred') || claims.find(x => x.rank !== 'deprecated');
    const url = best && best.mainsnak && best.mainsnak.datavalue && best.mainsnak.datavalue.value;
    try { const d = url && new URL(url).hostname.replace(/^www\./, '').toLowerCase(); return okDomain(d) ? d : ''; } catch (e) { return ''; }
  }
  /* Cherche « query » sur Wikidata et garde un résultat dont le nom correspond (à une faute près pour les noms longs). */
  async function searchWikidata(query) {
    const target = compact(query);
    if (target.length < 3 || target.length > 50) return '';
    const res = await getJson(WD + 'action=wbsearchentities&type=item&limit=8&language=fr&uselang=fr&search=' + encodeURIComponent(query));
    const close = s => { const c = compact(s); return c && (c === target || dist(c, target, tolerance(target.length)) <= tolerance(target.length)); };
    const hits = (res.search || []).filter(h => close(h.match && h.match.text) || close(h.label)).slice(0, 4);
    for (const h of hits) { const d = await officialSite(h.id); if (d) return d; }
    return '';
  }
  async function fromWikidata(title) {
    const ws = words(title);
    if (!ws.length) return '';
    // nom complet nettoyé, puis le premier mot distinctif (« Ypareo lorraine industrie » → « ypareo »)
    const tries = [ws.join(' ')];
    const first = ws.find(w => w.length >= 4);
    if (ws.length > 1 && first) tries.push(first);
    for (const q of tries) { const d = await searchWikidata(q); if (d) return d; }
    return '';
  }

  const memo = new Map();
  /* Renvoie le domaine du logo (« netflix.com ») ou '' si rien de fiable. Rejette en cas de souci réseau (à réessayer plus tard).
     Si l'icône n'existe pas, l'affichage garde simplement l'initiale. */
  function find(title) {
    const k = words(title).join(' ');
    if (!k) return Promise.resolve('');
    if (memo.has(k)) return memo.get(k);
    const p = (async () => {
      let d = fromList(title);
      if (d === null) d = await fromWikidata(title);
      return d && okDomain(d) ? d : '';
    })();
    memo.set(k, p);
    p.catch(() => memo.delete(k));
    return p;
  }

  window.Logos = { find, key: compact, ICON, VERSION: 2, _list: fromList };
})();
