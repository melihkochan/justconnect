const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

console.log('\x1b[36m[JustConnect · by Kochan]\x1b[0m Starting signaling server + desktop app...\n');

const server = spawn(npmCmd, ['run', 'dev', '--prefix', path.join(root, 'server')], {
  stdio: 'inherit',
  shell: isWin
});

const desktop = spawn(npmCmd, ['run', 'dev', '--prefix', path.join(root, 'desktop')], {
  stdio: 'inherit',
  shell: isWin
});

function cleanup() {
  if (!server.killed) server.kill();
  if (!desktop.killed) desktop.kill();
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

server.on('exit', (code) => {
  if (code !== 0 && code !== null) console.error('[Server] exited with code', code);
});

desktop.on('exit', (code) => {
  console.log('[Desktop] closed. Stopping signaling server...');
  cleanup();
});
