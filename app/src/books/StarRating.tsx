import { useId, useRef, type KeyboardEvent } from 'react'
import { Icon } from '../ui/Icon'
import { formatAverage, type ReviewSummary } from '../lib/reviews'

const STARS = [1, 2, 3, 4, 5] as const
const STAR_WORDS: Record<number, string> = { 1: '1 star', 2: '2 stars', 3: '3 stars', 4: '4 stars', 5: '5 stars' }

/** Read-only stars with a text alternative, e.g. "4 out of 5 stars". */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const rounded = Math.round(value)
  return (
    <span className="bk-stars" role="img" aria-label={`${formatAverage(value)} out of 5 stars`}>
      {STARS.map((star) => <Icon key={star} name="star" size={size} filled={star <= rounded} className={star <= rounded ? 'bk-star-on' : 'bk-star-off'} />)}
    </span>
  )
}

/** "★★★★☆ 4.3 · 6 ratings" — the club's average from member ratings. */
export function RatingSummary({ summary, size }: { summary: ReviewSummary; size?: number }) {
  return (
    <span className="bk-rating-summary">
      <Stars value={summary.average} size={size} />
      <span><strong>{formatAverage(summary.average)}</strong> · {summary.count} {summary.count === 1 ? 'rating' : 'ratings'}</span>
    </span>
  )
}

/**
 * A 1–5 star picker that behaves like a group of radio buttons: Tab moves into
 * the group, the arrow keys (or 1–5) change the rating, and screen readers hear
 * "3 stars, radio button, 3 of 5".
 */
export function StarInput({ value, onChange, label, disabled }: { value: number; onChange: (rating: number) => void; label: string; disabled?: boolean }) {
  const labelId = useId()
  const refs = useRef<Array<HTMLButtonElement | null>>([])

  function choose(rating: number) {
    const next = Math.min(5, Math.max(1, rating))
    onChange(next)
    refs.current[next - 1]?.focus()
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, star: number) {
    const current = value || star
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); choose(value ? current + 1 : 1) }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); choose(value ? current - 1 : 1) }
    else if (event.key === 'Home') { event.preventDefault(); choose(1) }
    else if (event.key === 'End') { event.preventDefault(); choose(5) }
    else if (/^[1-5]$/.test(event.key)) { event.preventDefault(); choose(Number(event.key)) }
  }

  return (
    <div className="bk-star-input">
      <span className="bk-field-label" id={labelId}>{label}</span>
      <div className="bk-star-row" role="radiogroup" aria-labelledby={labelId}>
        {STARS.map((star) => {
          const checked = value === star
          // Roving tab stop: the chosen star, or the first one when nothing is chosen yet.
          const tabbable = checked || (!value && star === 1)
          return (
            <button
              key={star}
              ref={(element) => { refs.current[star - 1] = element }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={STAR_WORDS[star]}
              tabIndex={tabbable ? 0 : -1}
              disabled={disabled}
              className={`bk-star-button${star <= value ? ' is-on' : ''}`}
              onClick={() => onChange(star)}
              onKeyDown={(event) => handleKey(event, star)}
            >
              <Icon name="star" size={28} filled={star <= value} />
            </button>
          )
        })}
        <span className="bk-star-caption" aria-hidden="true">{value ? STAR_WORDS[value] : 'Tap a star'}</span>
      </div>
    </div>
  )
}
