const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

console.log('\x1b[36m[JustConnect · by Kochan]\x1b[0m Launching signaling server + desktop app...\n');

const server = spawn(process.execPath, [path.join(root, 'server/src/index.js')], {
  stdio: 'inherit'
});

const desktop = spawn(npmCmd, ['run', 'start', '--prefix', path.join(root, 'desktop')], {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env, JUSTCONNECT_USE_DIST: '1' }
});

function cleanup() {
  if (!server.killed) server.kill();
  if (!desktop.killed) desktop.kill();
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

desktop.on('exit', () => {
  console.log('[JustConnect] Desktop closed. Stopping local signaling server...');
  cleanup();
});
