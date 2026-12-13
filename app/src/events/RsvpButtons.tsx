import { RSVP_LABELS, RSVP_STATUSES, type RsvpStatus } from '../lib/rsvp'
import { Icon } from '../ui/Icon'
import '../events.css'

/** Going / Maybe / Can't make it. The member's current choice is pressed and highlighted. */
export function RsvpButtons({
  value,
  onChange,
  disabled = false,
  compact = false,
  label = 'Your reply',
}: {
  value: RsvpStatus | null
  onChange: (status: RsvpStatus) => void
  disabled?: boolean
  compact?: boolean
  /** Read out by screen readers to name the group. */
  label?: string
}) {
  return (
    <div className={`rsvp-buttons${compact ? ' is-compact' : ''}`} role="group" aria-label={label}>
      {RSVP_STATUSES.map((status) => (
        <button
          key={status}
          type="button"
          className={`rsvp-button rsvp-button-${status}${value === status ? ' is-selected' : ''}`}
          aria-pressed={value === status}
          disabled={disabled}
          onClick={() => onChange(status)}
        >
          {value === status && <Icon name={status === 'no' ? 'x' : 'check'} size={18} />}
          {RSVP_LABELS[status]}
        </button>
      ))}
    </div>
  )
}
