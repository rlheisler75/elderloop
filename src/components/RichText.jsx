// Formatting editor + display for announcement bodies (see src/lib/richText.js).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bold, Italic, Underline, List, ListOrdered, AlignLeft, AlignCenter, Eraser, Code2 } from 'lucide-react'
import { bodyHtml, sanitizeHtml, textToHtml, htmlToText } from '../lib/richText'

// ── Display ─────────────────────────────────────────────────────
// fit: shrink the text (down to minScale of fontSize) until it fits the space its
// parent gives it. The parent must bound the height (flex column + min-height 0).
export function RichBody({ value, className = '', style, fit = false, fontSize, minScale = 0.35 }) {
  const ref = useRef(null)
  const html = bodyHtml(value)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    if (!fit || !ref.current) return
    const el = ref.current
    const measure = () => {
      // Largest scale that fits, by halving the gap (8 steps ≈ 0.3% precise).
      let lo = minScale, hi = 1
      const fits = s => { el.style.fontSize = `${fontSize * s}px`; return el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1 }
      if (fits(1)) { setScale(1); return }
      for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid }
      el.style.fontSize = `${fontSize * lo}px`
      setScale(lo)
    }
    measure()
    const ro = new ResizeObserver(() => measure())
    ro.observe(el.parentElement || el)
    return () => ro.disconnect()
  }, [fit, html, fontSize, minScale])

  if (!value) return null
  return (
    <div ref={ref} className={`rich-body ${className}`}
      style={{ ...style, ...(fit ? { fontSize: fontSize * scale, flex: '0 1 auto', minHeight: 0, overflow: 'hidden' } : fontSize ? { fontSize } : null) }}
      dangerouslySetInnerHTML={{ __html: html }} />
  )
}

// ── Editor ──────────────────────────────────────────────────────
const SIZES = [
  { label: 'Small',  em: '0.8em' },
  { label: 'Normal', em: null },
  { label: 'Large',  em: '1.3em' },
  { label: 'Huge',   em: '1.7em' },
]
// Colors that read on the dark signage backgrounds and on white portal cards.
const COLORS = [
  { label: 'Default', value: null },
  { label: 'Gold',  value: '#f59e0b' },
  { label: 'Red',   value: '#ef4444' },
  { label: 'Blue',  value: '#3b82f6' },
  { label: 'Green', value: '#22c55e' },
  { label: 'Purple', value: '#a855f7' },
]

export function RichTextEditor({ value, onChange, placeholder = '', minHeight = 140 }) {
  const ref = useRef(null)
  const lastEmitted = useRef(null)
  const [htmlMode, setHtmlMode] = useState(false)
  const [empty, setEmpty] = useState(!htmlToText(value || '').trim())

  // Load outside changes (opening an announcement, an AI draft) into the editor.
  useEffect(() => {
    if (htmlMode || !ref.current) return
    if (value === lastEmitted.current) return
    ref.current.innerHTML = value ? (/<[a-z]/i.test(value) ? sanitizeHtml(value) : textToHtml(value)) : ''
    setEmpty(!ref.current.textContent.trim())
  }, [value, htmlMode])

  const emit = () => {
    const el = ref.current
    if (!el) return
    const text = el.textContent.replace(/ /g, ' ').trim()
    const html = text || el.querySelector('hr') ? el.innerHTML : ''
    setEmpty(!text)
    lastEmitted.current = html
    onChange(html)
  }

  const exec = (cmd, arg) => {
    ref.current?.focus()
    document.execCommand('styleWithCSS', false, false)
    document.execCommand(cmd, false, arg)
    emit()
  }

  // Sizes as em spans so the TV can still scale the whole message to fit.
  const setSize = em => {
    ref.current?.focus()
    document.execCommand('styleWithCSS', false, false)
    document.execCommand('fontSize', false, '7')
    ref.current.querySelectorAll('font[size="7"]').forEach(f => {
      const span = document.createElement('span')
      if (em) span.style.fontSize = em
      span.innerHTML = f.innerHTML
      f.replaceWith(span)
    })
    emit()
  }

  const setColor = color => {
    if (color) exec('foreColor', color)
    else {
      ref.current?.focus()
      document.execCommand('styleWithCSS', false, false)
      document.execCommand('foreColor', false, '#010203')   // marker, then unwrap
      ref.current.querySelectorAll('font[color="#010203"]').forEach(f => f.replaceWith(...f.childNodes))
      emit()
    }
  }

  const onPaste = e => {
    const html = e.clipboardData.getData('text/html')
    const text = e.clipboardData.getData('text/plain')
    e.preventDefault()
    if (html) document.execCommand('insertHTML', false, sanitizeHtml(html, { strict: true }))
    else document.execCommand('insertHTML', false, textToHtml(text))
    emit()
  }

  const btn = 'p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors'
  const keep = e => e.preventDefault()   // keep the text selected when a button is pressed

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-brand-500">
      <div className="flex flex-wrap items-center gap-0.5 px-1.5 py-1 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
        {!htmlMode && <>
          <button type="button" title="Bold" onMouseDown={keep} onClick={() => exec('bold')} className={btn}><Bold size={15} /></button>
          <button type="button" title="Italic" onMouseDown={keep} onClick={() => exec('italic')} className={btn}><Italic size={15} /></button>
          <button type="button" title="Underline" onMouseDown={keep} onClick={() => exec('underline')} className={btn}><Underline size={15} /></button>
          <select title="Text size" value="" onChange={e => { const s = SIZES[Number(e.target.value)]; if (s) setSize(s.em) }}
            className="text-xs bg-transparent text-slate-600 dark:text-slate-300 px-1 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none">
            <option value="" disabled>Size</option>
            {SIZES.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
          </select>
          <span className="flex items-center gap-1 px-1">
            {COLORS.map(c => (
              <button key={c.label} type="button" title={`${c.label} text`} onMouseDown={keep} onClick={() => setColor(c.value)}
                className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600"
                style={{ background: c.value || 'linear-gradient(135deg, #fff 50%, #334155 50%)' }} />
            ))}
          </span>
          <button type="button" title="Bulleted list" onMouseDown={keep} onClick={() => exec('insertUnorderedList')} className={btn}><List size={15} /></button>
          <button type="button" title="Numbered list" onMouseDown={keep} onClick={() => exec('insertOrderedList')} className={btn}><ListOrdered size={15} /></button>
          <button type="button" title="Align left" onMouseDown={keep} onClick={() => exec('justifyLeft')} className={btn}><AlignLeft size={15} /></button>
          <button type="button" title="Center" onMouseDown={keep} onClick={() => exec('justifyCenter')} className={btn}><AlignCenter size={15} /></button>
          <button type="button" title="Clear formatting" onMouseDown={keep} onClick={() => exec('removeFormat')} className={btn}><Eraser size={15} /></button>
        </>}
        <button type="button" title={htmlMode ? 'Back to the editor' : 'Edit as HTML'}
          onClick={() => setHtmlMode(m => !m)}
          className={`${btn} ml-auto flex items-center gap-1 text-xs ${htmlMode ? 'text-brand-600 dark:text-brand-400' : ''}`}>
          <Code2 size={15} /> HTML
        </button>
      </div>
      {htmlMode ? (
        <textarea value={value || ''} onChange={e => { lastEmitted.current = null; onChange(e.target.value) }}
          spellCheck={false} style={{ minHeight }}
          className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none resize-y"
          placeholder="<p>Type or paste HTML here</p>" />
      ) : (
        <div className="relative">
          {empty && <div className="absolute top-2.5 left-4 text-sm text-slate-400 pointer-events-none">{placeholder}</div>}
          <div ref={ref} contentEditable suppressContentEditableWarning
            onInput={emit} onBlur={emit} onPaste={onPaste}
            style={{ minHeight, maxHeight: 360 }}
            className="rich-body overflow-y-auto px-4 py-2.5 text-sm text-slate-700 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none" />
        </div>
      )}
    </div>
  )
}
