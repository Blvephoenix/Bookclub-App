import type { BookFormValues, ClubBook } from '../lib/books'
import { BOOK_LIMITS } from '../lib/books'

const optional = <span className="optional-label">Optional</span>

/** The editable details of a book. The essentials are always visible; the rest sit under "More details". */
export function BookDetailsFields({
  idPrefix,
  draft,
  onChange,
  showAll = false,
}: {
  idPrefix: string
  draft: BookFormValues
  onChange: (values: BookFormValues) => void
  /** Open the "More details" section from the start (used when correcting a saved book). */
  showAll?: boolean
}) {
  const set = (field: keyof BookFormValues) => (event: { target: { value: string } }) => onChange({ ...draft, [field]: event.target.value })
  const hasExtras = Boolean(draft.publisher || draft.isbn10 || draft.pageCount || draft.language || draft.subtitle || draft.categories || draft.coverURL || draft.description)

  return (
    <div className="bk-details-fields">
      <div>
        <label htmlFor={`${idPrefix}-title`}>Title</label>
        <input id={`${idPrefix}-title`} required maxLength={BOOK_LIMITS.title} value={draft.title} onChange={set('title')} placeholder="Book title" autoComplete="off" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-authors`}>Author(s)</label>
        <input id={`${idPrefix}-authors`} required value={draft.authors} onChange={set('authors')} placeholder="e.g. Marilynne Robinson" autoComplete="off" aria-describedby={`${idPrefix}-authors-help`} />
        <p className="field-help" id={`${idPrefix}-authors-help`}>More than one author? Put a comma between the names.</p>
      </div>
      <div className="bk-form-grid">
        <div>
          <label htmlFor={`${idPrefix}-published`}>Year published {optional}</label>
          <input id={`${idPrefix}-published`} maxLength={BOOK_LIMITS.publishedDate} value={draft.publishedDate} onChange={set('publishedDate')} placeholder="e.g. 2021" autoComplete="off" />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-isbn13`}>ISBN-13 {optional}</label>
          <input id={`${idPrefix}-isbn13`} maxLength={20} inputMode="numeric" value={draft.isbn13} onChange={set('isbn13')} placeholder="The 13-digit number by the barcode" autoComplete="off" />
        </div>
      </div>
      <details className="bk-more-details" open={showAll || hasExtras || undefined}>
        <summary>More details <span className="optional-label">Optional</span></summary>
        <div className="bk-details-fields">
          <div className="bk-form-grid">
            <div>
              <label htmlFor={`${idPrefix}-pages`}>Number of pages</label>
              <input id={`${idPrefix}-pages`} inputMode="numeric" value={draft.pageCount} onChange={set('pageCount')} placeholder="e.g. 320" autoComplete="off" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-publisher`}>Publisher</label>
              <input id={`${idPrefix}-publisher`} maxLength={BOOK_LIMITS.publisher} value={draft.publisher} onChange={set('publisher')} autoComplete="off" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-isbn10`}>ISBN-10</label>
              <input id={`${idPrefix}-isbn10`} maxLength={20} value={draft.isbn10} onChange={set('isbn10')} placeholder="Older 10-character number" autoComplete="off" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-language`}>Language</label>
              <input id={`${idPrefix}-language`} maxLength={BOOK_LIMITS.language} value={draft.language} onChange={set('language')} placeholder="e.g. English" autoComplete="off" />
            </div>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-subtitle`}>Subtitle</label>
            <input id={`${idPrefix}-subtitle`} maxLength={BOOK_LIMITS.subtitle} value={draft.subtitle} onChange={set('subtitle')} autoComplete="off" />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-categories`}>Genres</label>
            <input id={`${idPrefix}-categories`} value={draft.categories} onChange={set('categories')} placeholder="e.g. Historical fiction, Faith" autoComplete="off" />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-cover`}>Link to a cover picture</label>
            <input id={`${idPrefix}-cover`} type="url" maxLength={BOOK_LIMITS.coverURL} value={draft.coverURL} onChange={set('coverURL')} placeholder="https://…" autoComplete="off" />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-description`}>What it’s about</label>
            <textarea id={`${idPrefix}-description`} rows={4} maxLength={BOOK_LIMITS.description} value={draft.description} onChange={set('description')} placeholder="A short description of the book" />
          </div>
        </div>
      </details>
    </div>
  )
}

/** Shown when the club already has a book with the same title and first author. */
export function DuplicateWarning({
  duplicates,
  allowDuplicate,
  onAllowDuplicateChange,
  hint,
}: {
  duplicates: ClubBook[]
  allowDuplicate: boolean
  onAllowDuplicateChange: (allowed: boolean) => void
  hint?: string
}) {
  if (duplicates.length === 0) return null
  return (
    <div className="bk-notice bk-notice-warn" role="status">
      <strong>Your club may already have this book</strong>
      <p>“{duplicates[0].title}” is already saved with the same title and author. {hint}</p>
      <label className="bk-check">
        <input type="checkbox" checked={allowDuplicate} onChange={(event) => onAllowDuplicateChange(event.target.checked)} />
        <span>This is a different book or edition — save it separately</span>
      </label>
    </div>
  )
}
