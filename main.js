const { app, BrowserWindow, ipcMain, Notification, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

// 데이터 경로
const NEXUS_DIR = path.join(os.homedir(), '.nexus');
if (!fs.existsSync(NEXUS_DIR)) fs.mkdirSync(NEXUS_DIR, { recursive: true });
app.setPath('userData', NEXUS_DIR);
const DATA_FILE = path.join(NEXUS_DIR, 'nexus-data.json');

// Supabase 연동
const SUPABASE_URL=process.env.SUPABASE_URL||'https://svejmrrybpadmbnrvgre.supabase.co';
const SUPABASE_KEY=process.env.SUPABASE_KEY||'sb_publishable_NgAueZS9tj-EWE-0F4YgfQ_S70GfAzt';

function loadData() { try { return fs.readFileSync(DATA_FILE, 'utf8'); } catch (e) { return null; } }
function saveData(json) {
  fs.writeFileSync(DATA_FILE, json, 'utf8');
  // Supabase에도 동기화 (빈 데이터 방지)
  try {
    const data = JSON.parse(json);
    if (!data.pages || !data.pages.length) return; // 빈 데이터는 동기화 안 함
    const clean = JSON.parse(JSON.stringify(data).replace(/\0/g, ''));
    fetch(SUPABASE_URL + '/rest/v1/nexus_data?id=eq.main', {
      method: 'PATCH',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + SUPABASE_KEY,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({ data: clean, updated_at: new Date().toISOString() })
    }).catch(() => {});
  } catch (e) {}
}

// 앱 시작 시 Supabase에서 최신 데이터 가져오기
async function syncFromSupabase() {
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/nexus_data?id=eq.main&select=data,updated_at', {
      headers: { 'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + SUPABASE_KEY }
    });
    const rows = await r.json();
    if (!rows.length || !rows[0].data) return;
    const remoteData = rows[0].data;
    const localRaw = loadData();
    if (!localRaw) { fs.writeFileSync(DATA_FILE, JSON.stringify(remoteData), 'utf8'); return; }
    const localData = JSON.parse(localRaw);
    const remoteTime = new Date(remoteData.lastSaved || 0).getTime();
    const localTime = new Date(localData.lastSaved || 0).getTime();
    if (remoteTime > localTime) {
      fs.writeFileSync(DATA_FILE, JSON.stringify(remoteData), 'utf8');
    }
  } catch (e) {}
}

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600,
    title: 'Nexus',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: true
    }
  });

  // 마이크 권한 자동 허용
  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    if (permission === 'media' || permission === 'microphone') callback(true);
    else callback(true);
  });

  // Google STT 서버 접근 허용
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders((details, callback) => {
    callback({ requestHeaders: { ...details.requestHeaders, Origin: 'https://www.google.com' } });
  });

  // Ctrl+스크롤 줌 허용
  mainWindow.webContents.setVisualZoomLevelLimits(1, 3);

  mainWindow.loadFile('index.html');
}

// ── 터미널 (다중 세션) ──
const termWorkers = {};

ipcMain.handle('term-start', (event, id, cols, rows) => {
  if (termWorkers[id]) { try { termWorkers[id].kill(); } catch (e) {} }

  const c = cols || 120;
  const r = rows || 30;
  const worker = spawn('node', [path.join(__dirname, 'term-worker.js'), String(c), String(r)], {
    cwd: os.homedir(),
    stdio: ['pipe', 'pipe', 'pipe']
  });

  let buf = '';
  worker.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      try {
        const msg = JSON.parse(line);
        if (msg.t === 'd' && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('term-data', id, msg.d);
        }
        if (msg.t === 'x' && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('term-exit', id);
        }
      } catch (e) {}
    }
  });

  worker.stderr.on('data', (data) => console.error('[term-' + id + ']', data.toString()));
  worker.on('close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('term-exit', id);
    delete termWorkers[id];
  });

  termWorkers[id] = worker;
  return true;
});

ipcMain.on('term-input', (event, id, data) => {
  const w = termWorkers[id];
  if (w && w.stdin && !w.stdin.destroyed) w.stdin.write(JSON.stringify({ t: 'i', d: data }) + '\n');
});

ipcMain.on('term-resize', (event, id, cols, rows) => {
  const w = termWorkers[id];
  if (w && w.stdin && !w.stdin.destroyed) w.stdin.write(JSON.stringify({ t: 'r', c: cols, r: rows }) + '\n');
});

ipcMain.on('term-kill', (event, id) => {
  const w = termWorkers[id];
  if (w) { try { w.kill(); } catch (e) {} delete termWorkers[id]; }
});

// ── 녹음 파일 저장 ──
const RECORDINGS_DIR = path.join(NEXUS_DIR, 'recordings');
if (!fs.existsSync(RECORDINGS_DIR)) fs.mkdirSync(RECORDINGS_DIR, { recursive: true });

ipcMain.handle('save-audio', (event, fileName, buffer) => {
  const filePath = path.join(RECORDINGS_DIR, fileName);
  fs.writeFileSync(filePath, buffer);
  return filePath;
});

ipcMain.handle('get-audio-path', (event, fileName) => {
  return path.join(RECORDINGS_DIR, fileName);
});

// ── 보드 데이터 ──
ipcMain.handle('load-board', () => loadData());

// ── CLAUDE.md 읽기/쓰기 ──
const CLAUDE_MD = path.join(NEXUS_DIR, 'CLAUDE.md');
ipcMain.handle('claude-md-read', () => {
  try { return fs.readFileSync(CLAUDE_MD, 'utf8'); } catch (e) { return ''; }
});
ipcMain.handle('claude-md-save', (event, content) => {
  fs.writeFileSync(CLAUDE_MD, content, 'utf8');
  return true;
});
ipcMain.on('save-board', (event, json) => {
  lastSaveFromApp = Date.now();
  saveData(json);
  // pages/ 폴더에도 자동 분리 저장
  try {
    const d = JSON.parse(json);
    const pagesDir = path.join(NEXUS_DIR, 'pages');
    if (!fs.existsSync(pagesDir)) fs.mkdirSync(pagesDir, { recursive: true });
    const index = {
      version: 2, lastSaved: d.lastSaved, globalEvents: d.globalEvents || [],
      pages: d.pages.map(p => {
        const safeName = (p.title || p.id).replace(/[<>:"\/\\|?*]/g, '').replace(/\s+/g, '_').slice(0, 50);
        const fileName = safeName + '.json';
        fs.writeFileSync(path.join(pagesDir, fileName), JSON.stringify(p, null, 2), 'utf8');
        return { id: p.id, title: p.title || '제목 없음', type: p.type, icon: p.icon || '📄', file: fileName, updatedAt: p.updatedAt };
      })
    };
    fs.writeFileSync(path.join(NEXUS_DIR, 'index.json'), JSON.stringify(index, null, 2), 'utf8');
  } catch (e) {}
  // 분리 저장 완료 후 타임스탬프 갱신 (연쇄 write가 fs.watch 트리거하는 것 방지)
  lastSaveFromApp = Date.now();
});

// ── 파일 변경 감지 → 앱에 자동 반영 ──
let lastSaveFromApp = 0;
let watchDebounce = null;
fs.watch(DATA_FILE, { persistent: false }, (eventType) => {
  // 앱 자체가 저장한 건 무시 (3초 이내)
  if (Date.now() - lastSaveFromApp < 3000) return;
  // 디바운스: 연속 이벤트 무시하고 마지막 것만 처리
  if (watchDebounce) clearTimeout(watchDebounce);
  watchDebounce = setTimeout(() => {
    watchDebounce = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      const data = loadData();
      if (data) mainWindow.webContents.send('board-updated', data);
    }
  }, 500);
});

// ── Google Calendar API ──
const { google } = require('googleapis');
const GCAL_CLIENT_ID = process.env.GCAL_CLIENT_ID || '';
const GCAL_CLIENT_SECRET = process.env.GCAL_CLIENT_SECRET || '';
const GCAL_REDIRECT = 'http://localhost:39847/oauth2callback';
const GCAL_TOKEN_FILE = path.join(NEXUS_DIR, 'gcal-token.json');

const oauth2Client = new google.auth.OAuth2(GCAL_CLIENT_ID, GCAL_CLIENT_SECRET, GCAL_REDIRECT);

// 저장된 토큰 로드
try {
  const token = JSON.parse(fs.readFileSync(GCAL_TOKEN_FILE, 'utf8'));
  oauth2Client.setCredentials(token);
} catch (e) {}

// 토큰 갱신 시 자동 저장
oauth2Client.on('tokens', (tokens) => {
  try {
    const existing = fs.existsSync(GCAL_TOKEN_FILE) ? JSON.parse(fs.readFileSync(GCAL_TOKEN_FILE, 'utf8')) : {};
    const merged = { ...existing, ...tokens };
    fs.writeFileSync(GCAL_TOKEN_FILE, JSON.stringify(merged, null, 2), 'utf8');
    oauth2Client.setCredentials(merged);
  } catch (e) {}
});

// OAuth 로그인
ipcMain.handle('gcal-auth', async () => {
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/calendar']
  });

  // 임시 로컬 서버로 콜백 받기
  return new Promise((resolve) => {
    const http = require('http');
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://localhost:39847');
      const code = url.searchParams.get('code');
      if (code) {
        try {
          const { tokens } = await oauth2Client.getToken(code);
          oauth2Client.setCredentials(tokens);
          fs.writeFileSync(GCAL_TOKEN_FILE, JSON.stringify(tokens, null, 2), 'utf8');
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<html><body style="font-family:sans-serif;text-align:center;padding:60px"><h2>✅ Google 캘린더 연동 완료!</h2><p>이 창을 닫아도 됩니다.</p><script>setTimeout(()=>window.close(),2000)</script></body></html>');
          server.close();
          resolve({ success: true });
        } catch (e) {
          res.writeHead(500);
          res.end('인증 실패: ' + e.message);
          server.close();
          resolve({ success: false, error: e.message });
        }
      }
    });
    server.listen(39847, () => {
      require('electron').shell.openExternal(authUrl);
    });
    // 60초 타임아웃
    setTimeout(() => { try { server.close() } catch (e) {} resolve({ success: false, error: 'timeout' }); }, 60000);
  });
});

// 로그인 상태 확인
ipcMain.handle('gcal-status', () => {
  try {
    const token = JSON.parse(fs.readFileSync(GCAL_TOKEN_FILE, 'utf8'));
    return { connected: !!token.access_token };
  } catch (e) { return { connected: false }; }
});

// 일정 추가/수정
ipcMain.handle('gcal-add-event', async (event, ev) => {
  try {
    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    const body = {
      summary: ev.title,
      description: ev.note || '',
      location: ev.location || '',
      start: ev.allDay
        ? { date: ev.date }
        : { dateTime: `${ev.date}T${ev.startTime}:00`, timeZone: 'Asia/Seoul' },
      end: ev.allDay
        ? { date: ev.endDate || ev.date }
        : { dateTime: `${ev.endDate || ev.date}T${ev.endTime || ev.startTime}:00`, timeZone: 'Asia/Seoul' },
    };
    const emails = (ev.attendees || []).filter(a => a.includes('@'));
    if (emails.length) body.attendees = emails.map(e => ({ email: e }));

    let res;
    if (ev.gcalEventId) {
      // 기존 이벤트 수정
      res = await calendar.events.update({ calendarId: 'primary', eventId: ev.gcalEventId, requestBody: body, sendUpdates: emails.length ? 'all' : 'none' });
    } else {
      // 새 이벤트 추가
      res = await calendar.events.insert({ calendarId: 'primary', requestBody: body, sendUpdates: emails.length ? 'all' : 'none' });
    }
    return { success: true, id: res.data.id };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// 일정 삭제
ipcMain.handle('gcal-delete-event', async (event, gcalEventId) => {
  try {
    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    await calendar.events.delete({ calendarId: 'primary', eventId: gcalEventId });
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// 로그아웃
ipcMain.handle('gcal-logout', () => {
  try { fs.unlinkSync(GCAL_TOKEN_FILE); } catch (e) {}
  oauth2Client.setCredentials({});
  return true;
});

// ── 포스트잇 메모 (자동 저장 + 복원) ──
const STICKY_FILE = path.join(NEXUS_DIR, 'stickies.json');
let stickyWindows = {};

function loadStickies() { try { return JSON.parse(fs.readFileSync(STICKY_FILE, 'utf8')); } catch (e) { return []; } }
function saveStickies(stickies) {
  fs.writeFileSync(STICKY_FILE, JSON.stringify(stickies, null, 2), 'utf8');
  // nexus-data.json에도 동기화
  try {
    const raw = loadData();
    if (raw) {
      const d = JSON.parse(raw);
      d.stickies = stickies;
      d.lastSaved = new Date().toISOString();
      lastSaveFromApp = Date.now();
      saveData(JSON.stringify(d));
      lastSaveFromApp = Date.now();
    }
  } catch (e) {}
}

function openStickyWindow(note) {
  if (stickyWindows[note.id]) { stickyWindows[note.id].focus(); return; }
  const sticky = new BrowserWindow({
    width: note.w || 260, height: note.h || 200, x: note.x || 100, y: note.y || 100,
    frame: false, alwaysOnTop: true, transparent: false,
    resizable: true, minimizable: false, maximizable: false,
    skipTaskbar: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });
  const escapedText = (note.text || '').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{background:${note.color || '#fbbf24'};font-family:'Segoe UI',sans-serif;border-radius:8px;overflow:hidden;display:flex;flex-direction:column;height:100vh}
    .bar{padding:6px 10px;display:flex;align-items:center;gap:6px;-webkit-app-region:drag;font-size:11px;font-weight:700;color:rgba(0,0,0,.6)}
    .bar button{-webkit-app-region:no-drag;background:none;border:none;cursor:pointer;font-size:14px;opacity:.5}
    .bar button:hover{opacity:1}
    textarea{flex:1;padding:10px;background:transparent;border:none;outline:none;font-size:13px;font-family:inherit;resize:none;color:#1a1a1a;line-height:1.5}
  </style></head><body>
    <div class="bar">📌 메모 <span style="flex:1"></span><button onclick="hideSelf()" title="숨기기">─</button><button onclick="closeSelf()" title="삭제">✕</button></div>
    <textarea id="t" placeholder="메모...">${escapedText}</textarea>
    <script>
      const {ipcRenderer}=require('electron');
      const t=document.getElementById('t');
      let timer;
      t.addEventListener('input',()=>{
        clearTimeout(timer);
        timer=setTimeout(()=>ipcRenderer.send('sticky-save','${note.id}',t.value),300);
      });
      function hideSelf(){ipcRenderer.send('sticky-hide','${note.id}')}
      function closeSelf(){ipcRenderer.send('sticky-remove','${note.id}')}
      t.focus();
    </script>
  </body></html>`;

  const stickyPath = path.join(NEXUS_DIR, `sticky_${note.id}.html`);
  fs.writeFileSync(stickyPath, html, 'utf8');
  sticky.loadFile(stickyPath);
  stickyWindows[note.id] = sticky;

  // 위치/크기 변경 시 저장
  const saveBounds = () => {
    try {
      const b = sticky.getBounds();
      const stickies = loadStickies();
      const s = stickies.find(n => n.id === note.id);
      if (s) { s.x = b.x; s.y = b.y; s.w = b.width; s.h = b.height; saveStickies(stickies); }
    } catch (e) {}
  };
  sticky.on('moved', saveBounds);
  sticky.on('resized', saveBounds);
  sticky.on('closed', () => { delete stickyWindows[note.id]; });
}

// 내용 저장
ipcMain.on('sticky-save', (event, noteId, text) => {
  const stickies = loadStickies();
  const s = stickies.find(n => n.id === noteId);
  if (s) { s.text = text; saveStickies(stickies); }
});

// 숨기기 (─ 버튼) — 데이터 유지, 창만 닫기
ipcMain.on('sticky-hide', (event, noteId) => {
  const stickies = loadStickies();
  const s = stickies.find(n => n.id === noteId);
  if (s) { s.hidden = true; saveStickies(stickies); }
  if (stickyWindows[noteId]) { try { stickyWindows[noteId].close(); } catch (e) {} delete stickyWindows[noteId]; }
});

// 삭제 (✕ 버튼)
ipcMain.on('sticky-remove', (event, noteId) => {
  const stickies = loadStickies().filter(n => n.id !== noteId);
  saveStickies(stickies);
  if (stickyWindows[noteId]) { try { stickyWindows[noteId].close(); } catch (e) {} delete stickyWindows[noteId]; }
});

// 포스트잇 목록 가져오기
ipcMain.handle('sticky-list', () => {
  return loadStickies();
});

// 숨긴 포스트잇 다시 보이기
ipcMain.handle('sticky-show', (event, noteId) => {
  const stickies = loadStickies();
  const s = stickies.find(n => n.id === noteId);
  if (s) { s.hidden = false; saveStickies(stickies); openStickyWindow(s); }
  return true;
});

// 대시보드에서 포스트잇 숨기기
ipcMain.handle('sticky-hide-from-dash', (event, noteId) => {
  const stickies = loadStickies();
  const s = stickies.find(n => n.id === noteId);
  if (s) { s.hidden = true; saveStickies(stickies); }
  if (stickyWindows[noteId]) { try { stickyWindows[noteId].close(); } catch (e) {} delete stickyWindows[noteId]; }
  return true;
});

// 새 포스트잇 생성
ipcMain.handle('sticky-create', (event, noteId, text, x, y) => {
  const colors = ['#fbbf24', '#4ade80', '#60a5fa', '#f472b6', '#a78bfa'];
  const note = { id: noteId, text: text || '', color: colors[Math.floor(Math.random() * 5)], x: x || 100, y: y || 100, w: 260, h: 200 };
  const stickies = loadStickies();
  stickies.push(note);
  saveStickies(stickies);
  openStickyWindow(note);
  return true;
});

ipcMain.handle('sticky-close', (event, noteId) => {
  if (stickyWindows[noteId]) { stickyWindows[noteId].close(); delete stickyWindows[noteId]; }
});

// 앱 시작 시 저장된 포스트잇 복원
function restoreStickies() {
  const stickies = loadStickies();
  stickies.filter(n => !n.hidden).forEach(note => openStickyWindow(note));
}

// 오늘 일정 포스트잇 자동 생성
function createTodayScheduleSticky() {
  try {
    const raw = loadData();
    if (!raw) return;
    const d = JSON.parse(raw);
    const events = d.globalEvents || [];
    const today = new Date().toISOString().slice(0, 10);
    const todayEvts = events.filter(e => e.date === today).sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    if (!todayEvts.length) return;

    // 이미 오늘 일정 포스트잇이 있으면 업데이트, 없으면 생성
    const stickies = loadStickies();
    const scheduleId = 'schedule_' + today;
    const existing = stickies.find(n => n.id === scheduleId);

    let text = '📅 ' + today + ' 일정\n───────────\n';
    todayEvts.forEach(e => {
      const time = e.allDay ? '하루종일' : (e.startTime || '') + (e.endTime ? '~' + e.endTime : '');
      const loc = e.location ? ' 📍' + e.location : '';
      text += time + '  ' + e.title + loc + '\n';
    });

    if (existing) {
      existing.text = text;
      saveStickies(stickies);
      if (stickyWindows[scheduleId]) {
        // 이미 열려있으면 내용 업데이트
        try { stickyWindows[scheduleId].close(); } catch (e) {}
        delete stickyWindows[scheduleId];
      }
    } else {
      const note = { id: scheduleId, text, color: '#60a5fa', x: 50, y: 50, w: 300, h: 220 };
      stickies.push(note);
      saveStickies(stickies);
    }
    const note = loadStickies().find(n => n.id === scheduleId);
    if (note) openStickyWindow(note);
  } catch (e) {}
}

// ── 일정 알림 (리마인더) ──
let reminderInterval = null;
let notifiedEvents = new Set();

function startReminder() {
  if (reminderInterval) clearInterval(reminderInterval);
  reminderInterval = setInterval(() => {
    try {
      const raw = loadData();
      if (!raw) return;
      const d = JSON.parse(raw);
      const events = d.globalEvents || [];
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      const nowMin = now.getHours() * 60 + now.getMinutes();

      events.forEach(e => {
        if (e.date !== today || e.allDay || !e.startTime) return;
        const [h, m] = e.startTime.split(':').map(Number);
        const evMin = h * 60 + m;
        const diff = evMin - nowMin;

        // 10분 전 알림
        if (diff > 0 && diff <= 10 && !notifiedEvents.has(e.id + today)) {
          notifiedEvents.add(e.id + today);
          new Notification({
            title: `📅 ${diff}분 후 — ${e.title}`,
            body: `${e.startTime}${e.endTime ? '~' + e.endTime : ''}${e.note ? '\n' + e.note : ''}`,
            icon: path.join(__dirname, 'icon.ico'),
            silent: false,
            timeoutType: 'never'
          }).show();
        }

        // 정시 알림
        if (diff === 0 && !notifiedEvents.has(e.id + today + '_now')) {
          notifiedEvents.add(e.id + today + '_now');
          new Notification({
            title: `🔔 지금 — ${e.title}`,
            body: `${e.startTime}${e.endTime ? '~' + e.endTime : ''}${e.note ? '\n' + e.note : ''}`,
            silent: false,
            timeoutType: 'never'
          }).show();
        }
      });

      // 자정에 리셋
      if (now.getHours() === 0 && now.getMinutes() === 0) notifiedEvents.clear();
    } catch (e) {}
  }, 30000); // 30초마다 체크
}

// 테스트 알림
ipcMain.handle('test-notification', () => {
  new Notification({
    title: '📅 10분 후 — 김세현님 면접',
    body: '14:00~15:00\n참석자: 김용석, 윤상석',
    silent: false,
    timeoutType: 'never'
  }).show();
  return true;
});

// ── 앱 시작 ──
app.whenReady().then(async () => {
  try { await Promise.race([syncFromSupabase(), new Promise((_,r) => setTimeout(() => r('timeout'), 5000))]); } catch(e) {}
  createWindow();
  startReminder();
  setTimeout(()=>{restoreStickies();createTodayScheduleSticky()}, 2000);
  // 실시간 동기화: 5초마다 Supabase 확인
  setInterval(async () => {
    try {
      const r = await fetch(SUPABASE_URL + '/rest/v1/nexus_data?id=eq.main&select=data,updated_at', {
        headers: { 'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + SUPABASE_KEY }
      });
      const rows = await r.json();
      if (!rows.length || !rows[0].data) return;
      const remoteData = rows[0].data;
      const localRaw = loadData();
      if (!localRaw) return;
      const localData = JSON.parse(localRaw);
      const remoteTime = new Date(remoteData.lastSaved || 0).getTime();
      const localTime = new Date(localData.lastSaved || 0).getTime();
      if (remoteTime > localTime) {
        fs.writeFileSync(DATA_FILE, JSON.stringify(remoteData), 'utf8');
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('board-updated', JSON.stringify(remoteData));
        }
      }
    } catch (e) {}
  }, 2000);
});
app.on('window-all-closed', () => {
  Object.values(termWorkers).forEach(w => { try { w.kill(); } catch (e) {} });
  app.quit();
});
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
