import { App } from '@modelcontextprotocol/ext-apps'

const app = new App({ name: '用量统计', version: '0.1.0' })
const connected = app.connect()

export async function call(name: string, args: Record<string, unknown>) {
  await connected
  const res = await app.callServerTool({ name, arguments: args })
  if (res.isError)
    throw new Error(
      res.content?.map((c) => (c.type === 'text' ? c.text : '')).join(' '),
    )
  return res
}
