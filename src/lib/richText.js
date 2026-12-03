// Rich text for announcements (signage, portals, Communication).
//
// announcements.body holds either plain text (everything saved before 2026-12-03, and
// AI-written drafts) or HTML from the formatting editor (RichTextEditor). Plain text
// keeps its spaces and line breaks when shown (Robert, 2026-12-03: a Community Center
// menu "has spaces and line breaks that did not carry over" to the TV). HTML is always
// sanitized before it is shown: a screen in the lobby must never run a script.
import DOMPurify from 'dompurify'

const TAGS = ['p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'span', 'font',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'hr', 'a',
  'table', 'thead', 'tbody', 'tr', 'td', 'th', 'center', 'small', 'big', 'sub', 'sup']
const ATTRS = ['style', 'color', 'size', 'align', 'colspan', 'rowspan', 'href', 'target']
// Inline styles that are kept. Sizes only in em / % so a screen can scale the whole
// message down to fit.
const STYLE_OK = {
  'font-weight': /^(bold|bolder|normal|[1-9]00)$/,
  'font-style': /^(italic|normal)$/,
  'text-decoration': /^[a-z -]+$/,
  'text-decoration-line': /^[a-z -]+$/,
  'text-align': /^(left|right|center|justify)$/,
  'color': /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i,
  'font-size': /^\d*\.?\d+(em|%)$/,
  'margin-left': /^\d*\.?\d+(em|px)$/,
  'padding-left': /^\d*\.?\d+(em|px)$/,
}

const HTML_RE = /<\/?(p|div|br|b|strong|i|em|u|s|span|font|ul|ol|li|h[1-6]|table|tr|td|center|blockquote|hr)\b[^>]*>/i
export const isHtml = s => typeof s === 'string' && HTML_RE.test(s)

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Plain text → HTML that looks the same (line breaks; runs of spaces kept).
export function textToHtml(s) {
  if (!s) return ''
  if (isHtml(s)) return s
  return escapeHtml(s).replace(/\r\n?/g, '\n').replace(/ {2}/g, ' &nbsp;').replace(/\n/g, '<br>')
}

function cleanStyles(root, { strict = false } = {}) {
  root.querySelectorAll('[style]').forEach(el => {
    const kept = []
    for (const decl of el.getAttribute('style').split(';')) {
      const i = decl.indexOf(':')
      if (i < 0) continue
      const prop = decl.slice(0, i).trim().toLowerCase()
      const val = decl.slice(i + 1).trim().replace(/\s*!important$/, '')
      if (strict && (prop === 'color' || prop === 'font-size')) continue
      if (STYLE_OK[prop]?.test(val)) kept.push(`${prop}: ${val}`)
    }
    if (kept.length) el.setAttribute('style', kept.join('; '))
    else el.removeAttribute('style')
  })
  root.querySelectorAll('a').forEach(a => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer') })
  if (strict) {
    // Pasted from Word / a web page: its colors and point sizes were made for white
    // paper, not a dark TV. Keep bold, italics, lists, alignment and line breaks.
    root.querySelectorAll('font').forEach(f => { f.removeAttribute('color'); f.removeAttribute('size') })
  }
}

export function sanitizeHtml(html, opts) {
  const frag = DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ATTRS, RETURN_DOM_FRAGMENT: true,
    // DOMPurify tests EVERY attribute value against this, not just links, so it must
    // also pass values with no scheme (colspan="2", align="center", size="5", #f59e0b).
    // Same shape as DOMPurify's default, with only https / http / mailto / tel schemes.
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  })
  cleanStyles(frag, opts)
  const div = document.createElement('div')
  div.appendChild(frag)
  return div.innerHTML
}

// What a body shows as: safe HTML, whether it was saved as text or HTML.
export const bodyHtml = s => (isHtml(s) ? sanitizeHtml(s) : textToHtml(s || ''))

// HTML → plain text (search, AI drafts, "is it empty?").
export function htmlToText(s) {
  if (!s) return ''
  if (!isHtml(s)) return s
  const div = document.createElement('div')
  div.innerHTML = DOMPurify.sanitize(
    s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '$&\n'))
  return (div.textContent || '').replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}
