import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const exe = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const child = spawn(exe, [root], { stdio: 'inherit', env, windowsHide: false });
child.on('error', err => { console.error(err); process.exit(1); });
child.on('exit', code => process.exit(code ?? 0));
