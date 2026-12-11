const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('veylDesktop', {
  seal: text => ipcRenderer.invoke('veyl:seal', text),
  unseal: blob => ipcRenderer.invoke('veyl:unseal', blob),
  bio: (mode, msg) => ipcRenderer.invoke('veyl:bio', mode, msg),
  clipboard: text => ipcRenderer.invoke('veyl:clipboard', text),
  clipboardClear: expected => ipcRenderer.invoke('veyl:clipboard-clear', expected),
  openExternal: url => ipcRenderer.invoke('veyl:open', url),
  signIn: opts => ipcRenderer.invoke('veyl:signin', opts),
  cancelSignIn: () => ipcRenderer.invoke('veyl:signin-cancel'),
  update: action => ipcRenderer.invoke('veyl:update', action),
  onUpdate: cb => {
    ipcRenderer.on('veyl:update', (_e, state) => cb(state));
    ipcRenderer.invoke('veyl:update', 'state').then(cb);
  },
});
