/**
 * Produce both halves of the game panel: `dist/index.js` (the Node row) and
 * `lib/client.js` (the browser module), in the module-loader envelope dialect.
 *
 * 产出游戏面板的两半：`dist/index.js`（Node 行）与 `lib/client.js`（浏览器模块），
 * 使用模块加载器的封装方言。
 *
 * @module @veren/game-ui/bundle
 */

import { spawnSync } from 'node:child_process'
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PLATFORM_MODULES } from '@veren/platform-modules'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageName = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name

/** Indent the bundled body one level so the envelope stays readable. 把打包体缩进一级，让封装可读。 */
const indent = text => text.split('\n').map(line => line === '' ? line : `    ${line}`).join('\n')

/** Emit the Node half: the empty Loader row the Web application scans. 产出 Node 半：Web 应用扫描的空 Loader 行。 */
async function emitNodeHalf() {
  const result = await build({
    entryPoints: [join(root, 'src/index.ts')],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'warning',
    external: ['@deepseek-ai/*'],
  })
  mkdirSync(join(root, 'dist'), { recursive: true })
  writeFileSync(join(root, 'dist/index.js'), result.outputFiles[0].text)
}

/** Emit the browser half inside the module-loader envelope. 在模块加载器封装里产出浏览器半。 */
async function emitClientHalf() {
  const styleSheets = readFileSync(join(root, 'src/client/styles.css'), 'utf8')
  const result = await build({
    entryPoints: [join(root, 'src/client/index.tsx')],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    logLevel: 'warning',
    external: PLATFORM_MODULES,
    define: {
      'process.env.NODE_ENV': '"production"',
      __GAME_CSS__: JSON.stringify(styleSheets),
    },
  })
  const envelope = [
    '/* Built by scripts/bundle.mjs - the browser half of the game panel. */',
    'window.__ModuleLoader__.load({',
    `  id: ${JSON.stringify(packageName)},`,
    '  factory: (require) => {',
    '    var module = { exports: {} };',
    '    var exports = module.exports;',
    indent(result.outputFiles[0].text),
    '    return module.exports;',
    '  },',
    '});',
    '',
  ].join('\n')
  mkdirSync(join(root, 'lib'), { recursive: true })
  writeFileSync(join(root, 'lib/client.js'), envelope)
  return envelope.length
}

const tsc = spawnSync(process.execPath, [resolve(root, '../../deepseek/deepseek-harness/node_modules/typescript/bin/tsc'), '-p', join(root, 'tsconfig.build.json')], { stdio: 'inherit' })
if (tsc.status !== 0) process.exit(tsc.status ?? 1)
await emitNodeHalf()
const clientBytes = await emitClientHalf()
console.log(`emitted dist/index.js and lib/client.js (${String(clientBytes)} bytes) for ${packageName}`)
