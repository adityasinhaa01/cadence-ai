import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, type ChildProcess } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bridgeDir = path.resolve(__dirname, '../../../../services/jobspy-bridge');

let bridgeProc: ChildProcess | null = null;

export function startJobSpyBridge(): void {
  if (
    process.env.ENABLE_LOCAL_JOBSPY === 'false' ||
    bridgeProc ||
    !fs.existsSync(path.join(bridgeDir, 'main.py'))
  ) {
    return;
  }

  const venvPython = path.join(bridgeDir, '.venv/bin/python');
  const pythonBin = fs.existsSync(venvPython) ? venvPython : 'python3';

  try {
    bridgeProc = spawn(
      pythonBin,
      ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '8000'],
      {
        cwd: bridgeDir,
        stdio: 'ignore',
        detached: false,
      }
    );

    bridgeProc.on('error', () => {
      bridgeProc = null;
    });

    bridgeProc.on('exit', () => {
      bridgeProc = null;
    });

    const cleanup = () => {
      if (bridgeProc && !bridgeProc.killed) {
        bridgeProc.kill('SIGTERM');
      }
    };
    process.once('exit', cleanup);
    process.once('SIGINT', cleanup);
    process.once('SIGTERM', cleanup);
  } catch {
    bridgeProc = null;
  }
}
