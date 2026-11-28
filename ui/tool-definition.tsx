import Markdown from 'markdown-to-jsx/react'
import { useId, useState } from 'react'
import type { Tool, ToolDefinition } from '../server/timeline.ts'

const views = [
  { id: 'markdown', label: 'Markdown' },
  { id: 'raw', label: '原文' },
] as const
type View = typeof views[number]['id']

const markdownOptions = {
  forceBlock: true,
  disableParsingRawHTML: true,
  ignoreHTMLBlocks: true,
  overrides: { img: ({ alt }: { alt?: string }) => alt },
}

function ToolParameters({ tool }: { tool: Tool }) {
  if (tool.type === 'custom') {
    const { format } = tool
    return format.type === 'grammar'
      ? <><code>{format.syntax}</code><pre><code>{format.definition}</code></pre></>
      : <p>文本</p>
  }
  const { properties, required } = tool.parameters
  const parameters = Object.entries(properties ?? {})
  if (!parameters.length) return <p>无参数</p>
  return (
    <dl className="tool-parameters">
      {parameters.map(([name, parameter]) => {
        const type = Array.isArray(parameter.type) ? parameter.type.join(' | ')
          : parameter.items?.type ? parameter.items.type + '[]' : parameter.type
        return (
          <div key={name}>
            <dt><code>{name}</code>{type && <span>{type}</span>}{required?.includes(name) && <span>必填</span>}</dt>
            <dd>{parameter.description && <Markdown options={markdownOptions}>{parameter.description}</Markdown>}</dd>
          </div>
        )
      })}
    </dl>
  )
}

function ToolEntry({ tool, view, grouped = false }: { tool: Tool; view: View; grouped?: boolean }) {
  const Heading = grouped ? 'h5' : 'h4'
  return (
    <section className="tool-definition-entry">
      <Heading><code>{tool.name}</code></Heading>
      {view === 'raw' ? <pre><code>{JSON.stringify(tool, null, 2)}</code></pre> : (
        <>
          {tool.description && <Markdown options={markdownOptions}>{tool.description}</Markdown>}
          <div className="tool-parameters-label">参数</div>
          <ToolParameters tool={tool} />
        </>
      )}
    </section>
  )
}

export function ToolDefinitionDetail({ definitions }: { definitions: ToolDefinition[] }) {
  const id = useId()
  const [view, setView] = useState<View>('markdown')
  return (
    <div className="tool-definition-detail">
      <div className="usage-tabs tool-definition-tabs" role="tablist" aria-label="工具定义格式" onKeyDown={(event) => {
        let next: View
        switch (event.key) {
          case 'Home': next = 'markdown'; break
          case 'End': next = 'raw'; break
          case 'ArrowLeft':
          case 'ArrowRight': next = view === 'markdown' ? 'raw' : 'markdown'; break
          default: return
        }
        event.preventDefault()
        setView(next)
        document.getElementById(id + '-' + next)!.focus()
      }}>
        {views.map(({ id: tab, label }) => (
          <button key={tab} id={id + '-' + tab} type="button" role="tab" aria-controls={id + '-panel-' + tab}
            aria-selected={view === tab} tabIndex={view === tab ? 0 : -1} onClick={() => setView(tab)}>{label}</button>
        ))}
      </div>
      {views.map(({ id: tab }) => (
        <div key={tab} className="tool-definition-panel" role="tabpanel" id={id + '-panel-' + tab}
          aria-labelledby={id + '-' + tab} tabIndex={0} hidden={view !== tab}>
          {view === tab && definitions.map((definition, index) => definition.type === 'namespace' ? (
            <section className="tool-definition-group" key={index}>
              <h4><code>{definition.name}</code></h4>
              {view === 'markdown' && definition.description && <Markdown options={markdownOptions}>{definition.description}</Markdown>}
              {definition.tools.map((tool, index) => <ToolEntry key={index} tool={tool} view={view} grouped />)}
            </section>
          ) : <ToolEntry key={index} tool={definition} view={view} />)}
        </div>
      ))}
    </div>
  )
}
