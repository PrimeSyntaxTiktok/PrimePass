// Veyl — processus principal Electron (Windows).
const { app, BrowserWindow, ipcMain, protocol, net, shell, Menu, safeStorage, clipboard, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { pathToFileURL } = require('url');

const APP_DIR = path.join(__dirname, '..', 'app');
const REPO = 'PrimeSyntaxTiktok/PrimePass';
const VERSION = app.getVersion();
let win = null;

app.setAppUserModelId('com.primesyntax.veyl');
if (process.env.VEYL_DATA) app.setPath('userData', process.env.VEYL_DATA);
nativeTheme.themeSource = 'dark';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!process.env.VEYL_DATA && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
}

/* ───────── Mises à jour (installateur Veyl personnalisé) ───────── */
let upd = { status: 'idle' };
let updAsset = null;
function sendUpd(patch) {
  upd = Object.assign({}, upd, patch);
  if (win && !win.isDestroyed()) win.webContents.send('veyl:update', upd);
}
function cmp(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Veyl-Desktop', Accept: 'application/vnd.github+json' } }, res => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { body += c; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
async function checkUpdate() {
  if (!app.isPackaged) { sendUpd({ status: 'uptodate' }); return; }
  sendUpd({ status: 'checking' });
  try {
    const rel = await getJson(`https://api.github.com/repos/${REPO}/releases/latest`);
    const asset = (rel.assets || []).find(a => /^Veyl-Setup-.*\.exe$/i.test(a.name));
    if (!asset || cmp(rel.tag_name, VERSION) <= 0) { sendUpd({ status: 'uptodate' }); return; }
    updAsset = asset;
    await download(asset, rel.tag_name.replace(/^v/, ''));
  } catch (e) { sendUpd({ status: 'error', message: 'Mise à jour impossible' }); }
}
function download(asset, version) {
  return new Promise((resolve, reject) => {
    const dir = path.join(os.tmpdir(), 'Veyl-update');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, asset.name);
    sendUpd({ status: 'downloading', version, percent: 0 });
    const get = (url, hops) => {
      https.get(url, { headers: { 'User-Agent': 'Veyl-Desktop', Accept: 'application/octet-stream' } }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 8) { res.resume(); get(res.headers.location, hops + 1); return; }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
        const total = Number(res.headers['content-length']) || asset.size || 0;
        let done = 0, last = -1;
        const hash = crypto.createHash('sha256');
        const out = fs.createWriteStream(file);
        res.on('data', c => {
          done += c.length; hash.update(c);
          const p = total ? Math.floor(done * 100 / total) : 0;
          if (p !== last) { last = p; sendUpd({ status: 'downloading', version, percent: p }); }
        });
        res.pipe(out);
        out.on('finish', () => {
          const digest = 'sha256:' + hash.digest('hex');
          if (asset.digest && asset.digest !== digest) { fs.rmSync(file, { force: true }); reject(new Error('Empreinte invalide')); return; }
          sendUpd({ status: 'ready', version, file });
          resolve();
        });
        out.on('error', reject);
      }).on('error', reject);
    };
    get(asset.browser_download_url, 0);
  });
}
function installUpdate() {
  if (upd.status !== 'ready' || !upd.file || !fs.existsSync(upd.file)) return;
  const child = spawn(upd.file, ['--update', '--pid', String(process.pid)], { detached: true, stdio: 'ignore' });
  child.unref();
  setTimeout(() => app.quit(), 200);
}

/* ───────── Connexion Google (navigateur + serveur local éphémère) ───────── */
const AUTH_PAGE = 'https://primesyntaxtiktok.github.io/PrimePass/app/auth.html';
let authFlow = null;
function stopAuth(err) {
  if (!authFlow) return;
  const f = authFlow; authFlow = null;
  clearTimeout(f.timer);
  setTimeout(() => { try { f.srv.close(); } catch (e) { /* déjà fermé */ } }, 800);
  if (err) f.reject(err);
}
function donePage(ok) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Veyl</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#06060b;color:#f3f1ff;font-family:Segoe UI,system-ui,sans-serif;text-align:center"><div><div style="width:64px;height:64px;margin:0 auto;border-radius:20px;display:grid;place-items:center;font-size:30px;background:${ok ? 'linear-gradient(135deg,#9a7dff,#4f63ff)' : '#3a1726'}">${ok ? '✓' : '!'}</div><h1 style="margin:18px 0 6px;font-size:22px">${ok ? 'Connexion réussie' : 'Échec de la connexion'}</h1><p style="color:#8e8aa8;margin:0">${ok ? 'Vous pouvez fermer cet onglet et revenir dans Veyl.' : 'Revenez dans Veyl et réessayez.'}</p></div><script>setTimeout(function(){window.close()},1200)</script></body>`;
}
function signIn(opts) {
  return new Promise((resolve, reject) => {
    const state = String(opts && opts.state || '');
    if (!/^[a-f0-9]{32}$/.test(state)) { reject(new Error('state')); return; }
    stopAuth(new Error('cancelled'));
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/cb') { res.writeHead(404); res.end(); return; }
      const id = u.searchParams.get('id');
      const ok = u.searchParams.get('state') === state && !!id && id.length < 8000;
      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(donePage(ok));
      if (!ok) return;
      stopAuth();
      resolve({ state, idToken: id });
      if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    });
    srv.on('error', e => { stopAuth(); reject(e); });
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      authFlow = { srv, reject, timer: setTimeout(() => stopAuth(new Error('timeout')), 10 * 60 * 1000) };
      shell.openExternal(`${AUTH_PAGE}?app=windows&port=${port}&state=${state}`);
    });
  });
}

/* ───────── Windows Hello (visage, empreinte ou code PIN Windows) ───────── */
const HELLO_PS = `param([string]$Mode,[string]$Msg)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0]
function Await($op,[Type]$t){$k=$asTask.MakeGenericMethod($t).Invoke($null,@($op));$k.Wait(-1)|Out-Null;$k.Result}
$null=[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
if($Mode -eq 'check'){Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])}
else{Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync($Msg)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])}`;
let helloCache = null;
function hello(mode, msg) {
  if (mode !== 'verify' && helloCache) return Promise.resolve(helloCache);
  return new Promise(resolve => {
    if (process.platform !== 'win32') { resolve(''); return; }
    const script = `& {${HELLO_PS}} -Mode '${mode === 'verify' ? 'verify' : 'check'}' -Msg '${String(msg || 'Veyl').replace(/'/g, "''").slice(0, 120)}'`;
    const enc = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', enc], { windowsHide: true, timeout: mode === 'verify' ? 120000 : 15000 }, (err, out) => {
      const r = err ? '' : String(out || '').trim();
      if (mode !== 'verify' && r) helloCache = r;
      resolve(r);
    });
  });
}

/* ───────── Fenêtre ───────── */
function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 840, minWidth: 420, minHeight: 600,
    backgroundColor: '#06060b',
    title: 'Veyl',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#a9a4c4', height: 40 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged || !!process.env.VEYL_DEVTOOLS,
    },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.control && input.shift && input.key.toLowerCase() === 'i' && (!app.isPackaged || process.env.VEYL_DEVTOOLS)) { win.webContents.toggleDevTools(); e.preventDefault(); }
  });
  win.loadURL('app://veyl/index.html' + (process.env.VEYL_QUERY || ''));

  if (process.env.VEYL_SNAPSHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.VEYL_SNAPSHOT, img.toPNG());
      app.quit();
    }, Number(process.env.VEYL_SNAPSHOT_DELAY) || 3000));
  }
}

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const { pathname } = new URL(req.url);
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(APP_DIR, rel));
    if (!file.startsWith(APP_DIR)) return new Response('Interdit', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  ipcMain.handle('veyl:seal', (e, text) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('DPAPI indisponible');
    return safeStorage.encryptString(String(text)).toString('base64');
  });
  ipcMain.handle('veyl:unseal', (e, b64) => safeStorage.decryptString(Buffer.from(String(b64), 'base64')));
  ipcMain.handle('veyl:bio', async (e, mode, msg) => {
    const r = await hello(mode, msg);
    if (mode === 'verify' && win && !win.isDestroyed()) { win.show(); win.focus(); }
    return r;
  });
  ipcMain.handle('veyl:clipboard', (e, text) => { clipboard.writeText(String(text)); });
  ipcMain.handle('veyl:clipboard-clear', (e, expected) => { if (clipboard.readText() === String(expected)) clipboard.clear(); });
  ipcMain.handle('veyl:open', (e, url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); });
  ipcMain.handle('veyl:signin', (e, opts) => signIn(opts));
  ipcMain.handle('veyl:signin-cancel', () => stopAuth(new Error('cancelled')));
  ipcMain.handle('veyl:update', (e, action) => {
    if (action === 'check') return checkUpdate();
    if (action === 'install') return installUpdate();
    return upd;
  });

  createWindow();
  if (app.isPackaged) setInterval(() => { if (upd.status !== 'ready' && upd.status !== 'downloading') checkUpdate(); }, 4 * 60 * 60 * 1000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
