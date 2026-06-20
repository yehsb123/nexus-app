// 별도 Node.js 프로세스에서 node-pty 실행 (시스템 Node.js 사용)
const pty = require('node-pty');
const os = require('os');
const path = require('path');

const NEXUS_DIR = path.join(os.homedir(), '.nexus');
const shell = pty.spawn('powershell.exe', ['-NoLogo'], {
  name: 'xterm-256color',
  cols: parseInt(process.argv[2]) || 120,
  rows: parseInt(process.argv[3]) || 30,
  cwd: NEXUS_DIR,
  env: {
    ...process.env,
    NEXUS_DATA: path.join(NEXUS_DIR, 'nexus-data.json'),
    NEXUS_APP: path.resolve(__dirname)
  }
});

// PTY → Electron (stdout으로 JSON 전송)
shell.onData((data) => {
  process.stdout.write(JSON.stringify({ t: 'd', d: data }) + '\n');
});

shell.onExit(({ exitCode }) => {
  process.stdout.write(JSON.stringify({ t: 'x', c: exitCode }) + '\n');
  process.exit(0);
});

// Electron → PTY (stdin으로 JSON 수신)
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let idx;
  while ((idx = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, idx);
    buf = buf.slice(idx + 1);
    try {
      const msg = JSON.parse(line);
      if (msg.t === 'i') shell.write(msg.d);
      if (msg.t === 'r') shell.resize(msg.c, msg.r);
    } catch (e) {}
  }
});
