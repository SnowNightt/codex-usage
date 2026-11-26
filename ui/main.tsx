import { useEffect, useState, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@modelcontextprotocol/ext-apps'
import type { Report, Row } from '../server/report.ts'
import './style.css'

const app = new App({ name: '用量统计', version: '0.1.0' })
const connected = app.connect()
async function call(name: string, args: Record<string, unknown>) {
  await connected
  const res = await app.callServerTool({ name, arguments: args })
  if (res.isError)
    throw new Error(
      res.content?.map((c) => (c.type === 'text' ? c.text : '')).join(' '),
    )
  return res
}
const tokenNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 })
const money = (n: number, maximumFractionDigits = 2) =>
  n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits,
  })
function formatTokens(n: number | null) {
  if (n === null) return '未上报'
  return n >= 1_000_000
    ? `${tokenNumber.format(n / 1_000_000)}M`
    : `${tokenNumber.format(n / 1_000)}K`
}
function tokens(r: Row) {
  return r.missing === r.requests && r.missing
    ? '未上报'
    : formatTokens(r.total) + (r.missing ? '（部分未上报）' : '')
}
function amount(r: Row) {
  return r.pending === r.requests && r.pending
    ? '待估算'
    : money(r.usd) + (r.pending ? ' + 待估算' : '')
}
function Dashboard() {
  const [days, setDays] = useState(7),
    [data, setData] = useState<Report>(),
    [chosen, choose] = useState<string>(),
    [open, expand] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let mounted = true,
      timer: ReturnType<typeof setTimeout>
    async function refresh() {
      const end = new Date(),
        start = new Date(end)
      start.setHours(0, 0, 0, 0)
      start.setDate(start.getDate() - days + 1)
      try {
        const res = await call('usage_report', {
          from: start.getTime(),
          to: end.getTime() + 1,
        })
        if (mounted) {
          setData(res.structuredContent as Report)
          setError('')
        }
      } catch (e) {
        if (mounted) setError(String(e))
      }
      if (mounted) timer = setTimeout(refresh, 8000)
    }
    void refresh()
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [days])
  const selected =
    data &&
    [
      data.total,
      ...data.total.children,
      ...data.projects.flatMap((p) => [
        p,
        ...p.children.flatMap((t) => [t, ...t.children]),
      ]),
    ].find((r) => r.id === chosen)
  function label(r: Row) {
    return (
      <button className="name" onClick={() => choose(r.id)}>
        {r.name}
      </button>
    )
  }
  function tree(r: Row, depth: number): React.ReactNode {
    const expanded = open.includes(r.id)
    return (
      <Fragment key={r.id}>
        <tr
          className={chosen === r.id ? 'selected' : ''}
          onClick={() => choose(r.id)}
        >
          <td>
            <div className="tree" style={{ paddingLeft: depth * 18 }}>
              {r.children.length > 0 ? (
                <button
                  className="twist"
                  aria-label={(expanded ? '收起 ' : '展开 ') + r.name}
                  aria-expanded={expanded}
                  onClick={(e) => {
                    e.stopPropagation()
                    expand(
                      expanded
                        ? open.filter((x) => x !== r.id)
                        : [...open, r.id],
                    )
                  }}
                >
                  {expanded ? '▾' : '▸'}
                </button>
              ) : (
                <span className="branch">└</span>
              )}
              {label(r)}
            </div>
          </td>
          <td>{tokens(r)}</td>
          <td>{r.hit === null ? '未上报' : (r.hit * 100).toFixed(1) + '%'}</td>
          <td>{amount(r)}</td>
        </tr>
        {expanded && r.children.map((c) => tree(c, depth + 1))}
      </Fragment>
    )
  }
  return (
    <main>
      <header>
        <h1>用量统计</h1>
        <select
          aria-label="时间范围"
          value={days}
          onChange={(e) => {
            setDays(Number(e.target.value))
            setData(undefined)
            choose(undefined)
          }}
        >
          <option value="1">今天</option>
          <option value="7">最近一周</option>
          <option value="14">最近两周</option>
          <option value="30">最近一个月</option>
        </select>
      </header>
      {error && <p role="alert">{error}</p>}
      {!data ? (
        !error && <p>正在读取用量…</p>
      ) : (
        <div className={'layout' + (selected ? ' detail-open' : '')}>
          <article>
            <section className="metrics">
              <div>
                <small>总 Token</small>
                <strong>{tokens(data.total)}</strong>
              </div>
              <div>
                <small>
                  API 等值 <i>USD</i>
                </small>
                <strong>{amount(data.total)}</strong>
              </div>
            </section>
            {data.total.pending > 0 && <p>{data.total.pending} 笔请求待估算</p>}
            <section>
              <h2>按模型汇总</h2>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>模型</th>
                      <th>总 Token</th>
                      <th>API 等值</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.total.children.map((r) => (
                      <tr
                        key={r.id}
                        className={r.id === chosen ? 'selected' : ''}
                        onClick={() => choose(r.id)}
                      >
                        <td>{label(r)}</td>
                        <td>{tokens(r)}</td>
                        <td>{amount(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.total.requests && (
                <div className="empty">所选时段暂无请求记录</div>
              )}
            </section>
            <section>
              <h2>项目与会话</h2>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>项目 / 会话 / 模型</th>
                      <th>总 Token</th>
                      <th>缓存命中率</th>
                      <th>API 等值</th>
                    </tr>
                  </thead>
                  <tbody>{data.projects.map((p) => tree(p, 0))}</tbody>
                </table>
              </div>
            </section>
          </article>
          {selected && (
            <aside>
              <div className="aside-title">
                <h2>费用明细</h2>
                <button
                  aria-label="关闭费用明细"
                  onClick={() => choose(undefined)}
                >
                  ×
                </button>
              </div>
              <h3>{selected.name}</h3>
              <p>
                {selected.requests} 笔模型请求 · {tokens(selected)} Token
              </p>
              <table>
                <thead>
                  <tr>
                    <th>类别</th>
                    <th>Token</th>
                    <th>单价¹</th>
                    <th>USD</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.details.map((l, i) => (
                    <Fragment key={i}>
                      {selected.details[i - 1]?.basis !== l.basis && (
                        <tr>
                          <th colSpan={4} className="basis">
                            {l.basis}
                          </th>
                        </tr>
                      )}
                      <tr>
                        <td>{l.category}</td>
                        <td>{formatTokens(l.tokens)}</td>
                        <td>{l.rate === null ? '—' : money(l.rate, 6)}</td>
                        <td>{l.usd === null ? '待估算' : money(l.usd)}</td>
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
              <div className="subtotal">
                <span>API 等值</span>
                <b>{amount(selected)}</b>
              </div>
              {selected.pending > 0 && <p>{selected.pending} 笔请求待估算</p>}
              <footer>¹ 每百万 Token 的美元单价</footer>
            </aside>
          )}
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Dashboard />)
