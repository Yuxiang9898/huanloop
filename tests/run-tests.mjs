import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outdir = path.join(os.tmpdir(), 'huanloop-tests')
fs.mkdirSync(outdir, { recursive: true })
const outfile = path.join(outdir, 'logic.test.mjs')

await build({
  entryPoints: [path.join(root, 'tests/logic.test.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  external: ['node:test', 'node:assert/strict'],
})

const result = spawnSync(process.execPath, ['--test', outfile], { stdio: 'inherit', cwd: root })
process.exit(result.status ?? 1)
