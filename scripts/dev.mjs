import { spawn } from 'node:child_process';
import net from 'node:net';

const API_PORT = Number(process.env.SKILL_ANALYZER_API_PORT || 8765);
const PYTHON_BIN = process.env.PYTHON_BIN || 'python3';

function waitForPort(port, host = '127.0.0.1', timeoutMs = 4000) {
  const start = Date.now();
  return new Promise((resolve) => {
    const attempt = () => {
      const socket = net.createConnection({ port, host });
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - start >= timeoutMs) {
          resolve(false);
        } else {
          setTimeout(attempt, 100);
        }
      });
    };
    attempt();
  });
}

const pyProc = spawn(
  PYTHON_BIN,
  ['scripts/api_server.py', '--port', String(API_PORT), '--host', '127.0.0.1'],
  { stdio: 'inherit', env: process.env }
);

let viteProc = null;
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (viteProc && !viteProc.killed) viteProc.kill('SIGTERM');
  if (pyProc && !pyProc.killed) pyProc.kill('SIGTERM');
  setTimeout(() => process.exit(code), 150);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

pyProc.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[dev] Python API exited unexpectedly with code ${code}`);
    shutdown(code || 1);
  }
});

await waitForPort(API_PORT);

const viteBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
viteProc = spawn(
  viteBin,
  ['vite', '--port=3000', '--host=0.0.0.0'],
  { stdio: 'inherit', env: process.env }
);

viteProc.on('exit', (code) => {
  if (!shuttingDown) shutdown(code || 0);
});
