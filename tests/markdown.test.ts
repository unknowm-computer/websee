import { describe, expect, it } from 'vitest'

import { renderMarkdown } from '@/services/markdown'

describe('Markdown preview', () => {
  it('renders Markdown blocks and keeps code literal', () => {
    const html = renderMarkdown([
      '# 안내', '', '- **항목**', '', '> 인용', '',
      '| 이름 |', '| --- |', '| WebSee |', '',
      '```html', '<b>예제</b>', '```',
    ].join('\n'))
    expect(html).toContain('<h1>안내</h1>')
    expect(html).toContain('<li><strong>항목</strong></li>')
    expect(html).toContain('<blockquote>')
    expect(html).toContain('<td>WebSee</td>')
    expect(html).toContain('&lt;b&gt;예제&lt;/b&gt;')
  })

  it('escapes embedded HTML and image labels without loading external resources', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n![<img src=x>](https://example.org/photo.png)')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&lt;img src=x&gt;')
    expect(html).not.toMatch(/<script|<img|photo\.png/)
  })

  it('allows only explicit web links and opens them separately', () => {
    const html = renderMarkdown('[링크](https://example.org) [문서](./file.md) [실행](javascript:alert(1))')
    expect(html.match(/href=/g)).toHaveLength(1)
    expect(html).toContain('href="https://example.org"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })
})
