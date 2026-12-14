import { getNextShow } from '../../lib/aws'
import { renderConfirmationEmail } from '../../lib/email'
import { renderInvite } from '../../lib/invite-email'
import { POSTAL_ADDRESS } from '../../lib/newsletter-config'
import { renderReminder } from '../../lib/newsletter/reminder-email'
import { renderWelcome } from '../../lib/welcome-email'
import { latestIssuePath, loadIssue, renderIssue } from './render'

interface El {
  tag: string
  style: string
  className: string
  children: Array<El | TextNode>
}

interface TextNode {
  text: string
}

const VOID_TAGS = new Set(['meta', 'link', 'img', 'br', 'hr', 'input', 'source', 'area', 'base', 'col', 'embed', 'wbr'])

function parseHtml(html: string): El {
  const root: El = { tag: 'root', style: '', className: '', children: [] }
  const stack: El[] = [root]
  let index = 0
  while (index < html.length) {
    if (html.startsWith('<!DOCTYPE', index) || html.startsWith('<!doctype', index)) {
      index = html.indexOf('>', index) + 1
      continue
    }
    if (html.startsWith('<!--', index)) {
      index = html.indexOf('-->', index) + 3
      continue
    }
    if (html[index] === '<') {
      if (html[index + 1] === '/') {
        index = html.indexOf('>', index) + 1
        stack.pop()
        continue
      }
      const end = html.indexOf('>', index)
      const raw = html.slice(index + 1, end)
      const selfClosing = /\/\s*$/.test(raw)
      const tag = (raw.match(/^([a-zA-Z0-9]+)/)?.[1] || '').toLowerCase()
      const style = raw.match(/\sstyle\s*=\s*"([^"]*)"/i)?.[1] || ''
      const className = raw.match(/\sclass\s*=\s*"([^"]*)"/i)?.[1] || ''
      const element: El = { tag, style, className, children: [] }
      stack[stack.length - 1].children.push(element)
      if (!selfClosing && !VOID_TAGS.has(tag)) stack.push(element)
      index = end + 1
      continue
    }
    const next = html.indexOf('<', index)
    const text = html.slice(index, next === -1 ? html.length : next)
    if (text) stack[stack.length - 1].children.push({ text })
    index = next === -1 ? html.length : next
  }
  return root
}

function textOutsideNestedCells(node: El | TextNode): string {
  if ('text' in node) return node.text
  if (node.tag === 'td' || node.tag === 'th') return ''
  return node.children.map((child) => textOutsideNestedCells(child)).join('')
}

function cellText(cell: El): string {
  return cell.children
    .map((child) => textOutsideNestedCells(child))
    .join('')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function hasPxLineHeight(style: string): boolean {
  return /line-height\s*:\s*\d+px/i.test(style)
}

function wrapsLongUrls(style: string): boolean {
  return /word-break\s*:\s*break-all/i.test(style) || /overflow-wrap\s*:\s*anywhere/i.test(style)
}

function isButton(element: El): boolean {
  return element.tag === 'a' && (/\bbtn\b/.test(element.className) || /text-transform\s*:\s*uppercase/i.test(element.style))
}

function lintEmail(name: string, html: string): string[] {
  const errors: string[] = []
  const root = parseHtml(html)

  function walk(element: El, ancestors: El[]): void {
    const chain = [...ancestors, element]
    if ((element.tag === 'td' || element.tag === 'th') && cellText(element) && !hasPxLineHeight(element.style)) {
      errors.push(`${name}: text cell is missing a px line-height (${cellText(element).slice(0, 70)})`)
    }
    if (isButton(element)) {
      if (!/padding\s*:/i.test(element.style)) {
        errors.push(`${name}: button link is missing padding`)
      }
      if (!/border\s*:/i.test(element.style)) {
        errors.push(`${name}: button link is missing a border`)
      }
      const cell = [...chain].reverse().find((node) => node.tag === 'td' || node.tag === 'th')
      if (!cell || !/border\s*:/i.test(cell.style)) {
        errors.push(`${name}: button cell is missing a border`)
      }
    }
    for (const child of element.children) {
      if ('text' in child) {
        const urls = child.text.match(/https?:\/\/[^\s<]+/g) || []
        for (const url of urls) {
          const decoded = url.replace(/&amp;/g, '&').replace(/&quot;/g, '"')
          if (decoded.length <= 40) continue
          if (!chain.some((node) => wrapsLongUrls(node.style))) {
            errors.push(`${name}: long URL is outside word-break styling (${decoded.slice(0, 70)})`)
          }
          const cell = [...chain].reverse().find((node) => node.tag === 'td' || node.tag === 'th')
          if (cell && /white-space\s*:\s*nowrap/i.test(cell.style)) {
            errors.push(`${name}: long URL sits in a cell with white-space:nowrap`)
          }
        }
        continue
      }
      walk(child, chain)
    }
  }

  walk(root, [])
  return errors
}

async function main(): Promise<void> {
  const show = await getNextShow()
  const invite = renderInvite({
    email: 'preview@example.com',
    confirmToken: 'preview-token',
    unsubscribeToken: 'preview-token',
    show,
  })
  const confirmation = renderConfirmationEmail('preview@example.com', 'preview-token', 'preview-token')
  const welcome = await renderWelcome({
    email: 'preview@example.com',
    unsubscribeToken: 'preview-token',
    show,
  })
  const issue = loadIssue(latestIssuePath())
  const newsletter = await renderIssue(issue, {
    unsubscribeUrl: 'https://thebandproject.live/unsubscribe?e=preview%40example.com&t=preview-token',
    postalAddress: POSTAL_ADDRESS,
    preview: true,
  })
  const reminder = show
    ? renderReminder({
        show,
        stage: 'd7',
        unsubscribeUrl: 'https://thebandproject.live/unsubscribe?e=preview%40example.com&t=preview-token',
      })
    : null

  const rendered = [
    ['invitation', invite.html],
    ['confirmation', confirmation.html],
    ['welcome', welcome.html],
    ['newsletter', newsletter.html],
    ...(reminder ? [['reminder', reminder.html] as const] : []),
  ] as const

  const broken = `<table><tr>
    <td style="font-size:16px;">Overlapping line</td>
    <td style="line-height:20px;"><a class="btn" href="https://thebandproject.live/newsletter/confirm?e=a" style="text-transform:uppercase;text-decoration:none;">Yes</a></td>
    <td style="line-height:20px;font-size:13px;white-space:nowrap;"><a href="https://thebandproject.live/newsletter/confirm?e=preview@example.com&amp;t=preview-token">https://thebandproject.live/newsletter/confirm?e=preview@example.com&amp;t=preview-token</a></td>
  </tr></table>`
  const brokenErrors = lintEmail('fixture', broken)
  const catchesLineHeight = brokenErrors.some((error) => error.includes('line-height'))
  const catchesPadding = brokenErrors.some((error) => error.includes('padding'))
  const catchesBorder = brokenErrors.some((error) => error.includes('border'))
  const catchesUrl = brokenErrors.some((error) => error.includes('word-break') || error.includes('nowrap'))
  if (!catchesLineHeight || !catchesPadding || !catchesBorder || !catchesUrl) {
    console.error('newsletter lint did not catch a broken fixture')
    for (const error of brokenErrors) console.error(error)
    process.exit(1)
  }

  const errors = rendered.flatMap(([name, html]) => lintEmail(name, html))
  if (errors.length > 0) {
    for (const error of errors) console.error(error)
    process.exit(1)
  }
  console.log(`newsletter lint ok (${rendered.map(([name]) => name).join(', ')})`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
