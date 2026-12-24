import { useId, useState, type KeyboardEvent } from 'react'
import { useLiveSearch } from '../lib/useLiveSearch'
import { Icon } from './Icon'

export type TagSuggestion = { value: string; detail?: string; imageURL?: string }

const noSuggestions = async (): Promise<TagSuggestion[]> => []

/**
 * A list field edited as removable chips. Type and press Enter (or comma, unless
 * `splitOnCommas` is off) to add an item. When `suggest` is provided, matching suggestions appear as the
 * person types (used for live book and author lookup).
 */
export function TagInput({
  label,
  hint,
  values,
  onChange,
  placeholder,
  maxItems,
  maxLength = 80,
  suggest,
  tone,
  splitOnCommas = true,
}: {
  label: string
  hint?: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
  maxItems: number
  maxLength?: number
  /** Must be a stable function (module-level or memoized). */
  suggest?: (query: string, signal: AbortSignal) => Promise<TagSuggestion[]>
  tone?: 'peach' | 'lilac' | 'warn'
  /** Turn off for things that can contain a comma themselves, such as book titles. */
  splitOnCommas?: boolean
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const { results, busy } = useLiveSearch(text, suggest ?? noSuggestions, { enabled: Boolean(suggest) && open })
  const full = values.length >= maxItems
  const options = results.filter((option) => !values.some((value) => value.toLowerCase() === option.value.toLowerCase())).slice(0, 6)
  const showList = Boolean(suggest) && open && text.trim().length >= 3 && (busy || options.length > 0)

  function add(raw: string) {
    addAll(splitOnCommas ? raw.split(/[,\n]/) : [raw])
  }

  /** `items` are added exactly as given; a picked suggestion is always one item. */
  function addAll(items: string[]) {
    const additions = items.map((item) => item.trim().slice(0, maxLength)).filter(Boolean)
    if (additions.length === 0) return
    const next = [...values]
    for (const item of additions) {
      if (next.length >= maxItems) break
      if (!next.some((value) => value.toLowerCase() === item.toLowerCase())) next.push(item)
    }
    onChange(next)
    setText('')
    setActiveIndex(-1)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && showList) {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, options.length - 1))
    } else if (event.key === 'ArrowUp' && showList) {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, -1))
    } else if (event.key === 'Enter' || (splitOnCommas && event.key === ',')) {
      // Enter must add an item rather than submit the whole form.
      event.preventDefault()
      if (activeIndex >= 0 && options[activeIndex]) addAll([options[activeIndex].value])
      else add(text)
    } else if (event.key === 'Escape') {
      setOpen(false)
    } else if (event.key === 'Backspace' && !text && values.length > 0) {
      onChange(values.slice(0, -1))
    }
  }

  return (
    <div className="tag-input">
      <label htmlFor={id}>{label} <span className="optional-label">OPTIONAL</span></label>
      {values.length > 0 && (
        <ul className="chip-list" aria-label={`${label}: added`}>
          {values.map((value) => (
            <li className={`chip${tone ? ` chip-${tone}` : ''}`} key={value}>
              {value}
              <button type="button" aria-label={`Remove ${value}`} onClick={() => onChange(values.filter((item) => item !== value))}><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="suggest-field">
        <div className="suggest-input-row">
          <input
            id={id}
            value={text}
            maxLength={maxLength}
            disabled={full}
            autoComplete="off"
            role={suggest ? 'combobox' : undefined}
            aria-expanded={suggest ? showList : undefined}
            aria-controls={suggest ? `${id}-options` : undefined}
            aria-autocomplete={suggest ? 'list' : undefined}
            placeholder={full ? `That’s the most we can keep (${maxItems})` : placeholder}
            onChange={(event) => { setText(event.target.value); setOpen(true); setActiveIndex(-1) }}
            onFocus={() => setOpen(true)}
            onBlur={() => { window.setTimeout(() => setOpen(false), 150); if (text.trim()) add(text) }}
            onKeyDown={handleKeyDown}
          />
          <button className="button button-soft" type="button" disabled={full || !text.trim()} onClick={() => add(text)}>Add</button>
        </div>
        {showList && (
          <ul className="suggest-list" id={`${id}-options`} role="listbox" aria-label={`${label} suggestions`}>
            {busy && options.length === 0 && <li className="suggest-status" role="status">Searching…</li>}
            {options.map((option, index) => (
              <li key={`${option.value}-${option.detail ?? ''}`} role="option" aria-selected={index === activeIndex}>
                {/* onMouseDown keeps the input from blurring before the click lands */}
                <button className={`suggest-option${index === activeIndex ? ' is-active' : ''}`} type="button" tabIndex={-1} onMouseDown={(event) => { event.preventDefault(); addAll([option.value]) }}>
                  {option.imageURL && <img src={option.imageURL} alt="" referrerPolicy="no-referrer" />}
                  <span>{option.value}{option.detail && <small>{option.detail}</small>}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {hint && <p className="field-help">{hint}</p>}
    </div>
  )
}
