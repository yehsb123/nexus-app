<p align="center">
  <img src="icon.png" width="120" alt="Nexus">
</p>

<h1 align="center">Nexus</h1>

<p align="center">
  <strong>All-in-one Personal Dashboard</strong><br>
  메모 · 시트 · 캘린더 · 터미널 · PDF — 하나의 앱에서
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Electron-41-47848F?logo=electron&logoColor=white" alt="Electron">
  <img src="https://img.shields.io/badge/Platform-Windows-0078D4?logo=windows&logoColor=white" alt="Windows">
  <img src="https://img.shields.io/badge/Theme-JARVIS_Dark-00bfff" alt="Theme">
  <img src="https://img.shields.io/badge/Sync-Supabase-3ECF8E?logo=supabase&logoColor=white" alt="Supabase">
</p>

---

## Features

| Feature | Description |
|---------|-------------|
| **Block Editor** | Notion 스타일 블록 에디터 — 제목, 목록, 할 일, 코드, 인용, 콜아웃, 토글, 이미지 |
| **Spreadsheet** | 행/열 편집, 컬럼 리사이즈, CSV/XLSX 내보내기·가져오기 |
| **Calendar** | 글로벌 일정 관리, 카테고리/우선순위, Google Calendar 연동 |
| **Terminal** | 내장 터미널 (다중 탭 + 분할), Claude 자동 실행 |
| **PDF Export** | 4가지 테마 (보라/블루/다크/미니멀) PDF 변환 |
| **Sticky Notes** | 바탕화면 포스트잇 메모 (항상 위) |
| **Cloud Sync** | Supabase 실시간 동기화 — PC, 웹, 모바일 데이터 공유 |
| **File Import** | .md, .txt, .pdf, .json, .xlsx, .csv 파일 가져오기 |

## Tech Stack

```
Frontend     Vanilla HTML/CSS/JS (Single Page)
Runtime      Electron 41
Terminal     node-pty + xterm.js
Data         Local JSON + Supabase (Cloud)
Calendar     Google Calendar API (OAuth2)
Spreadsheet  SheetJS (xlsx)
PDF          pdf.js
```

## Quick Start

```bash
# 개발 모드
cd nexus-app
npm install
npm start

# 빌드 (Windows)
npm run build
# → dist/win-unpacked/Nexus.exe
```

## Web Version

모바일/웹 버전도 있습니다:

```
https://nexus-web-black-gamma.vercel.app
```

PC 앱과 Supabase를 통해 실시간 동기화됩니다.

## Project Structure

```
nexus-app/
├── main.js          # Electron main process
├── preload.js       # Context bridge (IPC)
├── index.html       # UI (Single HTML)
├── term-worker.js   # Terminal PTY worker
├── icon.png / .ico  # App icon
└── package.json     # Config & build settings

~/.nexus/
├── nexus-data.json  # All data (pages, events, folders)
├── stickies.json    # Sticky notes
├── gcal-token.json  # Google Calendar token
├── pages/           # Individual page backups
└── CLAUDE.md        # AI context rules
```

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+N` | 새 메모 |
| `Ctrl+S` | 저장 |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 되돌리기 / 다시하기 |
| `Ctrl+`` ` | 터미널 토글 |
| `Ctrl+Shift+T` | 새 터미널 탭 |
| `Ctrl+Shift+S` | 터미널 분할 |
| `Ctrl+0` | 줌 초기화 |
| `/` | 블록 타입 변경 |
| `Esc` | 모달 닫기 |

## License

Private — Personal use only.
