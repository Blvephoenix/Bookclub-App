import { useState } from 'react'
import type { ClubEvent } from '../lib/events'
import { buildIcs, googleCalendarUrl, icsFileName } from '../lib/ics'
import { Icon } from '../ui/Icon'

/** "Add to calendar" (downloads a calendar file) and a Google Calendar link. */
export function CalendarLinks({ event }: { event: ClubEvent }) {
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)

  function download() {
    try {
      const url = URL.createObjectURL(new Blob([buildIcs(event)], { type: 'text/calendar;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = icsFileName(event.title)
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 4000)
      setMessage({ text: 'Downloaded. Open the file to add this gathering to your calendar.', failed: false })
    } catch {
      setMessage({ text: 'We couldn’t create the calendar file on this device. Try the Google Calendar link instead.', failed: true })
    }
  }

  return (
    <div className="ev-calendar">
      <div className="ev-calendar-actions">
        <button className="button button-soft" type="button" onClick={download}><Icon name="download" size={18} /> Add to calendar</button>
        <a className="button button-outline" href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer">
          <Icon name="calendar" size={18} /> Google Calendar <Icon name="external" size={15} /><span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      </div>
      <p className={message?.failed ? 'ev-error' : 'ev-muted'} role="status">
        {message?.text ?? '“Add to calendar” works with Apple Calendar, Outlook and most phones.'}
      </p>
    </div>
  )
}
