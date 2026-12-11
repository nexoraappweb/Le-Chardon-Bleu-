// Build : esbuild (bundle + minification + empreintes de fichiers) → dist/
import { build, context } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const watch = process.argv.includes('--watch');
const out = 'dist';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const opts = {
  entryPoints: { app: 'src/main.tsx' },
  bundle: true, outdir: `${out}/assets`, format: 'esm', target: ['es2022', 'safari15'],
  minify: !watch, sourcemap: watch ? 'inline' : false, entryNames: '[name].[hash]', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' }, metafile: true, logLevel: 'info',
  loader: { '.svg': 'dataurl' },
};

function html(meta) {
  const files = Object.keys(meta.outputs).map((f) => path.basename(f));
  const js = files.find((f) => f.endsWith('.js')); const css = files.find((f) => f.endsWith('.css'));
  fs.writeFileSync(`${out}/index.html`, `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#050706">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<title>DASHMADE — Personnalise tes widgets CarPlay</title>
<meta name="description" content="Choisis tes widgets, ton style et tes photos. Récupère des visuels parfaitement cadrés pour WidgetKit.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23050706'/%3E%3Cpath d='M8 8h8a8 8 0 010 16H8z' fill='%2339ff6a'/%3E%3C/svg%3E">
${css ? `<link rel="stylesheet" href="/assets/${css}">` : ''}
</head>
<body>
<div id="root"></div>
<noscript>DASHMADE nécessite JavaScript.</noscript>
<script type="module" src="/assets/${js}"></script>
</body>
</html>`);
}

if (watch) {
  const ctx = await context({ ...opts, plugins: [{ name: 'html', setup(b) { b.onEnd((r) => r.metafile && html(r.metafile)); } }] });
  await ctx.watch();
} else {
  const r = await build(opts);
  html(r.metafile);
  if (fs.existsSync('public')) fs.cpSync('public', out, { recursive: true });
  const size = Object.entries(r.metafile.outputs).map(([f, o]) => `${path.basename(f)} ${(o.bytes / 1024).toFixed(1)} Ko`);
  console.log('Build OK :', size.join(' · '));
}
