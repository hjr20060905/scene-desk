import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import electronPath from 'electron'

const root = resolve(import.meta.dirname, '..')
const userData = join(root, '.test-data', 'userdata')
const dev = process.argv.includes('--dev')

mkdirSync(userData, { recursive: true })
console.log(`[isolated] userData: ${userData}`)

let command
let args

if (dev) {
  const bin = join(root, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js')
  if (!existsSync(bin)) {
    console.error('[isolated] electron-vite is not installed. Run npm install first.')
    process.exit(1)
  }
  command = process.execPath
  args = [bin, 'dev']
} else {
  const main = join(root, 'out', 'main', 'index.js')
  if (!existsSync(main)) {
    console.error('[isolated] build not found. Run npm run build first.')
    process.exit(1)
  }
  command = electronPath
  args = [main]
}

const child = spawn(command, args, {
  cwd: root,
  env: { ...process.env, SCENE_DESK_USER_DATA: userData },
  stdio: 'inherit'
})

child.on('error', (error) => {
  console.error('[isolated] failed to start:', error)
  process.exit(1)
})

child.on('exit', (code) => {
  process.exit(code ?? 0)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
