#!/usr/bin/env node
// Builds standalone/command-center.html: the whole command center in ONE file that opens with a
// double-click (no server, no internet). It leaves out the 3D street view, which needs three.js.
//
//   npm run build:standalone

let build
try {
  ;({ build } = await import('esbuild'))
} catch {
  console.error('This script needs esbuild. Run:  npm install --no-save esbuild   and try again.')
  process.exit(1)
}
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const result = await build({
  entryPoints: [join(root, 'src/main.jsx')],
  bundle: true,
  write: false,
  outdir: 'out',
  format: 'iife',
  minify: true,
  target: ['chrome100', 'firefox100', 'safari15'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
  plugins: [
    {
      name: 'no-3d',
      setup(b) {
        b.onResolve({ filter: /street\/index\.js$/ }, () => ({ path: join(root, 'src/street/none.js') }))
      },
    },
  ],
})

const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script')
const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Unified Crisis Command Center · Be'er Sheva</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`
mkdirSync(join(root, 'standalone'), { recursive: true })
const out = join(root, 'standalone/command-center.html')
writeFileSync(out, html)
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB`)
