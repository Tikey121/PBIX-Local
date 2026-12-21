const { contextBridge, ipcRenderer, webUtils } = require('electron')

// No renderer-provided paths, arbitrary shell commands or IPC channel names.
if (process.isMainFrame) contextBridge.exposeInMainWorld('pbixDesktop', {
  profile: () => ipcRenderer.sendSync('profile'),
  save: data => ipcRenderer.sendSync('save-profile', data),
  identify: file => ipcRenderer.sendSync('identify', webUtils.getPathForFile(file)),
  reopen: id => ipcRenderer.invoke('reopen', id),
  defaults: () => ipcRenderer.invoke('default-apps'),
})
