import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const [mode, ...extraArgs] = process.argv.slice(2)

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

let cmd
let args

if (mode === 'electron') {
  cmd = require('electron')
  args = ['.', ...extraArgs]
} else {
  cmd = process.execPath
  const pkgDir = dirname(require.resolve('electron-vite/package.json'))
  const viteBin = join(pkgDir, 'bin', 'electron-vite.js')
  args = [viteBin, mode || 'dev', ...extraArgs]
}

const child = spawn(cmd, args, {
  stdio: 'inherit',
  env
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
  } else {
    process.exit(code ?? 0)
  }
})
