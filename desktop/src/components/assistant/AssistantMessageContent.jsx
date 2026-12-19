import { useState } from 'react'
import Markdown from 'react-markdown'
import { Highlight } from 'prism-react-renderer'
import remarkGfm from 'remark-gfm'
import { trustedAssistantImageUrl } from '../../utils/assistantImages.js'
import { isBlockCode, normalizeAssistantText, normalizedCodeLanguage, remarkSafeLineBreaks } from '../../utils/assistantMarkdown.js'
import { trustedExternalWebUrl } from '../../utils/externalLinks.js'

const draculaTheme = {
  plain: {
    color: '#f8f8f2',
    backgroundColor: '#0a0d18',
  },
  styles: [
    { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: '#6272a4', fontStyle: 'italic' } },
    { types: ['punctuation'], style: { color: '#f8f8f2' } },
    { types: ['property', 'tag', 'boolean', 'number', 'constant', 'symbol', 'deleted'], style: { color: '#ffb86c' } },
    { types: ['selector', 'attr-name', 'string', 'char', 'builtin', 'inserted'], style: { color: '#50fa7b' } },
    { types: ['operator', 'entity', 'url'], style: { color: '#ff79c6' } },
    { types: ['atrule', 'attr-value', 'keyword'], style: { color: '#ff79c6', fontWeight: 'bold' } },
    { types: ['function', 'class-name'], style: { color: '#8be9fd', fontWeight: 'bold' } },
    { types: ['regex', 'important', 'variable'], style: { color: '#f1fa8c' } },
    { types: ['type'], style: { color: '#bd93f9', fontWeight: 'bold' } },
  ],
}

function ReadableParagraph({ children }) {
  return <p className="assistant-p">{children}</p>
}

function CodeBlock({ code, language }) {
  const [copyState, setCopyState] = useState('idle')

  const cleanCode = String(code || '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\t/g, '  ')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cleanCode)
      setCopyState('copied')
      window.setTimeout(() => setCopyState('idle'), 1600)
    } catch {
      setCopyState('failed')
    }
  }

  return (
    <section className="assistant-code-block">
      <header>
        <span className="code-language-tag">{language === 'text' ? 'Code' : language}</span>
        <div className="code-block-actions">
          <button type="button" onClick={copy} aria-label="Copy code to clipboard">
            {copyState === 'copied' ? '✓ Copied' : copyState === 'failed' ? 'Copy failed' : '📋 Copy'}
          </button>
        </div>
      </header>
      <Highlight theme={draculaTheme} code={cleanCode} language={language}>
        {({ className, style, tokens, getLineProps, getTokenProps }) => (
          <pre className={className} style={style}>
            <code>
              {tokens.map((line, lineIndex) => (
                <span key={lineIndex} {...getLineProps({ line })} className="assistant-code-line">
                  <span className="assistant-code-line-text">
                    {line.map((token, tokenIndex) => (
                      <span key={tokenIndex} {...getTokenProps({ token })} />
                    ))}
                  </span>
                </span>
              ))}
            </code>
          </pre>
        )}
      </Highlight>
    </section>
  )
}

function AssistantImage({ src, alt = '' }) {
  const [failed, setFailed] = useState(false)
  const trustedSrc = trustedAssistantImageUrl(src)
  if (!trustedSrc || failed) {
    return <span className="assistant-image-reference">[Image unavailable: {alt || 'reference'}]</span>
  }
  return (
    <figure className="assistant-public-image">
      <img
        src={trustedSrc}
        alt={alt || 'Public person'}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      {alt ? <figcaption>{alt}</figcaption> : null}
    </figure>
  )
}

function AssistantLink({ href, children, title }) {
  const [failed, setFailed] = useState(false)
  const trustedHref = trustedExternalWebUrl(href)
  if (!trustedHref) {
    return <span className="assistant-link-blocked" title="This link was blocked for safety">{children}</span>
  }

  const openLink = async (event) => {
    const desktop = globalThis.window?.mymateDesktop
    if (!desktop?.openExternalLink) return
    event.preventDefault()
    try {
      await desktop.openExternalLink(trustedHref)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <a
      href={trustedHref}
      target="_blank"
      rel="noopener noreferrer"
      title={failed ? 'Could not open this link. Select it to try again.' : title}
      className={failed ? 'assistant-external-link open-failed' : 'assistant-external-link'}
      onClick={openLink}
    >
      {children}
      <span className="assistant-external-mark" aria-hidden="true">↗</span>
    </a>
  )
}

export default function AssistantMessageContent({ content }) {
  const normalized = normalizeAssistantText(content || '')
  return (
    <div className="assistant-markdown">
      <Markdown
        remarkPlugins={[remarkGfm, remarkSafeLineBreaks]}
        components={{
          p: ({ children }) => <ReadableParagraph>{children}</ReadableParagraph>,
          h1: ({ children }) => <h1 className="assistant-h1">{children}</h1>,
          h2: ({ children }) => <h2 className="assistant-h2">{children}</h2>,
          h3: ({ children }) => <h3 className="assistant-h3">{children}</h3>,
          h4: ({ children }) => <h4 className="assistant-h4">{children}</h4>,
          ul: ({ children }) => <ul className="assistant-ul">{children}</ul>,
          ol: ({ children }) => <ol className="assistant-ol">{children}</ol>,
          li: ({ children }) => <li className="assistant-li">{children}</li>,
          strong: ({ children }) => <strong className="assistant-strong">{children}</strong>,
          table: ({ children }) => (
            <div className="assistant-table-scroll" role="region" aria-label="Scrollable response table" tabIndex={0}>
              <table>{children}</table>
            </div>
          ),
          pre: ({ children }) => children,
          code: ({ className = '', children }) => {
            const value = String(children).replace(/\n$/, '')
            if (isBlockCode(className, value)) {
              return <CodeBlock code={value} language={normalizedCodeLanguage(className)} />
            }
            return <code className="assistant-inline-code">{children}</code>
          },
          a: ({ href, children, title }) => <AssistantLink href={href} title={title}>{children}</AssistantLink>,
          img: ({ src, alt = '' }) => <AssistantImage src={src} alt={alt} />,
        }}
      >
        {normalized}
      </Markdown>
    </div>
  )
}
