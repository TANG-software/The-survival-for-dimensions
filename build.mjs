import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = 'dist/TheSurvivalForDimensions.html';
mkdirSync('dist', { recursive: true });

const res = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  write: false,
  define: { __BUILDTIME__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC') },
});

const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/index.html', 'utf8').replace('/*__BUNDLE__*/', () => js);
writeFileSync(out, html);
console.log(out, (html.length / 1024).toFixed(0) + ' KB');
