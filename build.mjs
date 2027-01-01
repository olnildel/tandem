import { build } from 'esbuild';
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

const emulator = process.argv.includes('--emulator');
const out = emulator ? 'dist-emulator' : 'dist';
rmSync(out, { recursive: true, force: true });
cpSync('public', out, { recursive: true });
await build({
  entryPoints: ['src/app.js'], outfile: `${out}/app.js`, bundle: true, minify: !emulator,
  format: 'esm', target: 'es2022', legalComments: 'linked', define: { __EMULATOR__: String(emulator) },
});
if (emulator) {
  const page = `${out}/index.html`;
  writeFileSync(page, readFileSync(page, 'utf8').replace('https://*.googleapis.com', 'http://127.0.0.1:*'));
}
