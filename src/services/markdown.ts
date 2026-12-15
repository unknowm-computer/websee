import MarkdownIt from 'markdown-it'

// Local documents must not inject HTML or fetch resources when the preview opens.
const markdown = new MarkdownIt({ html: false })

markdown.renderer.rules.image = (tokens, index) => {
  const label = tokens[index].content || '이미지'
  return `<span class="markdown-preview__image">[${markdown.utils.escapeHtml(label)}]</span>`
}

markdown.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
  const token = tokens[index]
  const href = token.attrGet('href')
  if (typeof href !== 'string' || !/^https?:\/\//i.test(href)) {
    // Relative paths cannot be resolved against the extension page.
    token.attrs = null
  } else {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }
  return renderer.renderToken(tokens, index, options)
}

export function renderMarkdown(text: string): string {
  return markdown.render(text)
}
