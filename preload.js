const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexus', {
  // 터미널 (다중 세션)
  termStart: (id, cols, rows) => ipcRenderer.invoke('term-start', id, cols, rows),
  termInput: (id, data) => ipcRenderer.send('term-input', id, data),
  termResize: (id, cols, rows) => ipcRenderer.send('term-resize', id, cols, rows),
  termKill: (id) => ipcRenderer.send('term-kill', id),
  onTermData: (cb) => ipcRenderer.on('term-data', (e, id, data) => cb(id, data)),
  onTermExit: (cb) => ipcRenderer.on('term-exit', (e, id) => cb(id)),

  // 보드 데이터
  loadBoard: () => ipcRenderer.invoke('load-board'),
  saveBoard: (json) => ipcRenderer.send('save-board', json),
  onBoardUpdated: (cb) => ipcRenderer.on('board-updated', (e, data) => cb(data)),

  // 클립보드
  copyText: (text) => require('electron').clipboard.writeText(text),
  pasteText: () => require('electron').clipboard.readText(),

  // CLAUDE.md
  claudeMdRead: () => ipcRenderer.invoke('claude-md-read'),
  claudeMdSave: (content) => ipcRenderer.invoke('claude-md-save', content),

  // 포스트잇
  stickyList: () => ipcRenderer.invoke('sticky-list'),
  stickyCreate: (id, text, x, y) => ipcRenderer.invoke('sticky-create', id, text, x, y),
  stickyShow: (id) => ipcRenderer.invoke('sticky-show', id),
  stickyHide: (id) => ipcRenderer.invoke('sticky-hide-from-dash', id),
  stickyClose: (id) => ipcRenderer.invoke('sticky-close', id),

  // Google Calendar
  gcalAuth: () => ipcRenderer.invoke('gcal-auth'),
  gcalStatus: () => ipcRenderer.invoke('gcal-status'),
  gcalAddEvent: (ev) => ipcRenderer.invoke('gcal-add-event', ev),
  gcalDeleteEvent: (id) => ipcRenderer.invoke('gcal-delete-event', id),
  gcalLogout: () => ipcRenderer.invoke('gcal-logout'),
  testNotification: () => ipcRenderer.invoke('test-notification'),
  // 녹음 파일 저장
  saveAudio: (fileName, arrayBuffer) => ipcRenderer.invoke('save-audio', fileName, Buffer.from(arrayBuffer)),
  getAudioPath: (fileName) => ipcRenderer.invoke('get-audio-path', fileName),

  setZoom: (level) => require('electron').webFrame.setZoomFactor(level),
  getZoom: () => require('electron').webFrame.getZoomFactor(),
});
