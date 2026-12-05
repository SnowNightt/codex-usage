import { useEffect, useState } from 'react'
import type { ActionDetail } from '../server/timeline.ts'
import { call } from './client.ts'
import { ToolDefinitionDetail } from './tool-definition.tsx'

export function useActionBody(open: boolean, snapshot: string, id: number) {
  const [body, setBody] = useState<ActionDetail | { error: string }>()
  useEffect(() => {
    if (!open || body) return
    let mounted = true
    call('session_action', { snapshot, action: id }).then(
      (result) => { if (mounted) setBody(result.structuredContent as ActionDetail) },
      (reason: unknown) => { if (mounted) setBody({ error: String(reason) }) },
    )
    return () => { mounted = false }
  }, [open, body, snapshot, id])
  return body
}

export function ActionBody({ body }: { body: ActionDetail | { error: string } | undefined }) {
  if (!body) return <p>正在读取…</p>
  if ('error' in body) return <p role="alert">{body.error}</p>
  return 'definitions' in body
    ? <ToolDefinitionDetail definitions={body.definitions} />
    : <pre>{body.detail}</pre>
}
