import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  logLevel: 'info',
};

await Promise.all([
  build({ ...common, entryPoints: ['main.ts'], outfile: 'dist/main.js', external: ['electron'] }),
  build({ ...common, entryPoints: ['preload.ts'], outfile: 'dist/preload.js', external: ['electron'] }),
  build({
    entryPoints: ['src/renderer.ts'],
    outfile: 'dist/renderer.js',
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    logLevel: 'info',
  }),
]);
