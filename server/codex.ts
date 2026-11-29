import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

const codexExecutable = execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    "Join-Path (Get-AppxPackage -Name OpenAI.Codex).InstallLocation 'app\\resources\\codex.exe' -ErrorAction Stop",
  ],
  { encoding: 'utf8', windowsHide: true },
).trim()

export async function withCodex<T>(
  work: (rpc: (method: string, params: object) => Promise<any>) => Promise<T>,
): Promise<T> {
  const child = spawn(
    codexExecutable,
    ['app-server', '--stdio'],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
  )
  let sequence = 0
  const pending = new Map<
    number,
    { resolve: (v: any) => void; reject: (e: Error) => void }
  >()
  function failed(e: Error) {
    for (const p of pending.values()) p.reject(e)
    pending.clear()
  }
  child.on('error', failed)
  child.on('exit', (code) =>
    failed(new Error('Codex App Server 已退出 (' + code + ')')),
  )
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    const msg = JSON.parse(line),
      p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    if (msg.error) p.reject(new Error(msg.error.message))
    else p.resolve(msg.result)
  })
  const rpc = (method: string, params: object) =>
    new Promise<any>((resolve, reject) => {
      const id = ++sequence
      pending.set(id, { resolve, reject })
      child.stdin.write(JSON.stringify({ id, method, params }) + '\n')
    })
  try {
    await rpc('initialize', {
      clientInfo: { name: 'codex_usage', version: '0.1.0' },
      capabilities: { experimentalApi: true },
    })
    child.stdin.write('{"method":"initialized"}\n')
    return await work(rpc)
  } finally {
    lines.close()
    child.stdin.end()
    child.kill()
  }
}
