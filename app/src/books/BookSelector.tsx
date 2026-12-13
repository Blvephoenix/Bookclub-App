import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../ui/Icon'
import { isbnFromQuery, onlineBookLookup, type BookLookupResult } from '../lib/bookLookup'
import { useLiveSearch } from '../lib/useLiveSearch'
import {
  bookYear,
  findPossibleDuplicates,
  findReusableBook,
  isBookFormComplete,
  matchesBookQuery,
  normalizeBookForm,
  previewBookForm,
  sortBooksByTitle,
  type BookMetadata,
  type ClubBook,
} from '../lib/books'
import { BookCover, BookSummary } from './BookCover'
import { BookDetailsFields, DuplicateWarning } from './BookDetailsFields'
import { manualBookChoice, noBookChoice, type BookChoice } from './data'

const WEB_MIN_LENGTH = 3
const SAVED_LIMIT = 6

type WebRow = { result: BookLookupResult; preview: BookMetadata; saved: ClubBook | null }

function ResultButton({ book, tag, onChoose }: { book: BookMetadata; tag?: string; onChoose: () => void }) {
  return (
    <li>
      <button className="bk-result" type="button" onClick={onChoose}>
        <BookCover book={book} />
        <BookSummary book={book} />
        {tag && <span className="chip bk-result-tag">{tag}</span>}
        <span className="bk-result-go"><span className="visually-hidden">Choose this book</span><Icon name="chevronRight" size={18} /></span>
      </button>
    </li>
  )
}

/**
 * One search box for choosing a book anywhere in the app. As the person types
 * it shows the club's own saved books straight away and, a moment later,
 * matches from the web. Nothing is saved until the surrounding form is saved.
 */
export function BookSelector({
  idPrefix,
  books,
  choice,
  onChoiceChange,
  initialQuery = '',
}: {
  idPrefix: string
  books: ClubBook[]
  choice: BookChoice
  onChoiceChange: (choice: BookChoice) => void
  /** Text to start the search with (e.g. an AI suggestion). */
  initialQuery?: string
}) {
  const [query, setQuery] = useState(initialQuery)
  const [editingDetails, setEditingDetails] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const resultsRef = useRef<HTMLDivElement | null>(null)
  const searching = choice.kind === 'none'
  const trimmedQuery = query.trim()
  const web = useLiveSearch(query, onlineBookLookup.search, { minLength: WEB_MIN_LENGTH, enabled: searching })

  const savedMatches = useMemo(() => {
    const matching = sortBooksByTitle(books).filter((book) => matchesBookQuery(book, trimmedQuery))
    return matching.slice(0, trimmedQuery ? SAVED_LIMIT : 4)
  }, [books, trimmedQuery])

  const webRows = useMemo<WebRow[]>(() => web.results.map((result) => {
    const preview = previewBookForm(result.form)
    return { result, preview, saved: findReusableBook(books, preview) }
  }), [books, web.results])

  const selectedBook = choice.kind === 'saved' ? books.find((book) => book.id === choice.bookId) : undefined

  function chooseWebRow(row: WebRow) {
    if (row.saved) {
      onChoiceChange({ kind: 'saved', bookId: row.saved.id })
      return
    }
    // If the lookup returned something we cannot save as-is, open the form so it can be fixed.
    setEditingDetails(!isBookFormComplete(row.result.form))
    onChoiceChange({ kind: 'new', draft: row.result.form, fromWeb: true, allowDuplicate: false })
  }

  function addManually() {
    setEditingDetails(true)
    onChoiceChange(manualBookChoice(isbnFromQuery(trimmedQuery) ? '' : trimmedQuery))
  }

  function searchAgain() {
    setEditingDetails(false)
    onChoiceChange(noBookChoice)
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }

  /** Arrow keys move between the search box and the result buttons. */
  function moveFocus(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Escape') return
    const buttons = Array.from(resultsRef.current?.querySelectorAll<HTMLButtonElement>('button.bk-result') ?? [])
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      if (index >= 0) { event.preventDefault(); inputRef.current?.focus() }
      return
    }
    if (buttons.length === 0) return
    event.preventDefault()
    if (event.key === 'ArrowDown') buttons[Math.min(index + 1, buttons.length - 1)]?.focus()
    else if (index <= 0) inputRef.current?.focus()
    else buttons[index - 1]?.focus()
  }

  let webStatus = ''
  if (trimmedQuery.length < WEB_MIN_LENGTH) webStatus = trimmedQuery ? 'Keep typing to search the web too…' : ''
  else if (web.busy) webStatus = 'Searching…'
  else if (web.failed) webStatus = 'We couldn’t reach the book search just now. You can still add the book yourself below.'
  else if (webRows.length === 0) webStatus = 'No matches on the web. Check the spelling, or add the book yourself below.'

  return (
    <fieldset className="bk-selector">
      <legend>Book</legend>

      {searching && (
        <div className="bk-search" onKeyDown={moveFocus}>
          <label htmlFor={`${idPrefix}-book-search`}>Find a book</label>
          <div className="bk-search-box">
            <Icon name="search" size={20} />
            <input
              ref={inputRef}
              id={`${idPrefix}-book-search`}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Type a title, author, or ISBN"
              autoComplete="off"
              aria-describedby={`${idPrefix}-book-search-help`}
              aria-controls={`${idPrefix}-book-results`}
            />
          </div>
          <p className="field-help" id={`${idPrefix}-book-search-help`}>
            Matches appear as you type. Use the down arrow or Tab to move through them.
          </p>

          <div className="bk-results" id={`${idPrefix}-book-results`} ref={resultsRef}>
            {savedMatches.length > 0 && (
              <section aria-labelledby={`${idPrefix}-saved-heading`}>
                <h3 className="bk-group-heading" id={`${idPrefix}-saved-heading`}><Icon name="book" size={16} /> Already in your club</h3>
                <ul className="bk-result-list">
                  {savedMatches.map((book) => (
                    <ResultButton key={book.id} book={book} onChoose={() => onChoiceChange({ kind: 'saved', bookId: book.id })} />
                  ))}
                </ul>
              </section>
            )}
            {trimmedQuery && (
              <section aria-labelledby={`${idPrefix}-web-heading`}>
                <h3 className="bk-group-heading" id={`${idPrefix}-web-heading`}><Icon name="search" size={16} /> From the web</h3>
                <p className="bk-search-status" role="status" aria-live="polite">{webStatus}</p>
                {webRows.length > 0 && (
                  <ul className={`bk-result-list${web.busy ? ' is-stale' : ''}`}>
                    {webRows.map((row) => (
                      <ResultButton key={row.result.sourceId} book={row.saved ?? row.preview} tag={row.saved ? 'In your club' : undefined} onChoose={() => chooseWebRow(row)} />
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>

          <div className="bk-manual-row">
            <span>Can’t find it?</span>
            <button className="button button-outline" type="button" onClick={addManually}><Icon name="plus" size={18} /> Add it yourself</button>
          </div>
        </div>
      )}

      {choice.kind === 'saved' && (
        <div className="bk-chosen">
          <BookCover book={selectedBook} size="md" />
          <div className="bk-chosen-copy">
            {selectedBook ? <BookSummary book={selectedBook} /> : <p className="field-help">This book is no longer in your club’s list. Please choose another.</p>}
            <button className="bk-link-button" type="button" onClick={searchAgain}>Choose a different book</button>
          </div>
        </div>
      )}

      {choice.kind === 'new' && (
        <NewBookPanel
          idPrefix={idPrefix}
          books={books}
          choice={choice}
          onChoiceChange={onChoiceChange}
          editing={editingDetails || !choice.fromWeb}
          onEditingChange={setEditingDetails}
          onSearchAgain={searchAgain}
        />
      )}
    </fieldset>
  )
}

function NewBookPanel({
  idPrefix,
  books,
  choice,
  onChoiceChange,
  editing,
  onEditingChange,
  onSearchAgain,
}: {
  idPrefix: string
  books: ClubBook[]
  choice: Extract<BookChoice, { kind: 'new' }>
  onChoiceChange: (choice: BookChoice) => void
  editing: boolean
  onEditingChange: (editing: boolean) => void
  onSearchAgain: () => void
}) {
  const preview = previewBookForm(choice.draft)
  let details: BookMetadata | null = null
  let problem = ''
  try {
    details = normalizeBookForm(choice.draft)
  } catch (cause) {
    problem = cause instanceof Error ? cause.message : ''
  }
  const reusable = details ? findReusableBook(books, details) : null
  const duplicates = details && !reusable ? findPossibleDuplicates(books, details) : []
  const year = bookYear(preview.publishedDate)
  const facts = [year, preview.pageCount ? `${preview.pageCount} pages` : '', preview.publisher ?? ''].filter(Boolean).join(' · ')

  return (
    <div className="bk-new-book">
      {choice.fromWeb ? (
        <div className="bk-confirm-card">
          <BookCover book={preview} size="md" />
          <div className="bk-chosen-copy">
            <p className="bk-confirm-eyebrow"><Icon name="check" size={16} /> We found this book — look right?</p>
            <strong className="bk-confirm-title">{preview.title}</strong>
            <span>{preview.authors.join(', ')}</span>
            {facts && <span className="bk-confirm-facts">{facts}</span>}
            <div className="bk-inline-actions">
              <button className="bk-link-button" type="button" aria-expanded={editing} aria-controls={`${idPrefix}-details-panel`} onClick={() => onEditingChange(!editing)}>
                <Icon name="edit" size={16} /> {editing ? 'Hide details' : 'Edit details'}
              </button>
              <button className="bk-link-button" type="button" onClick={onSearchAgain}>Choose a different book</button>
            </div>
          </div>
        </div>
      ) : (
        <p className="field-help">Fill in what you know — only the title and author are needed. The book is saved for your club when you save this page.</p>
      )}

      <div id={`${idPrefix}-details-panel`} hidden={!editing}>
        {editing && (
          <BookDetailsFields idPrefix={idPrefix} draft={choice.draft} onChange={(draft) => onChoiceChange({ ...choice, draft })} />
        )}
      </div>

      {!editing && problem && <p className="auth-error" role="alert">{problem} Choose “Edit details” to fix it.</p>}
      {reusable && (
        <p className="bk-notice" role="status"><Icon name="info" size={18} /> Your club already has “{reusable.title}” saved, so we’ll use that one.</p>
      )}
      <DuplicateWarning
        duplicates={duplicates}
        allowDuplicate={choice.allowDuplicate}
        onAllowDuplicateChange={(allowDuplicate) => onChoiceChange({ ...choice, allowDuplicate })}
        hint="If it’s the same book, search again and pick it from “Already in your club”."
      />
      {!choice.fromWeb && (
        <button className="bk-link-button" type="button" onClick={onSearchAgain}><Icon name="arrowLeft" size={16} /> Search for the book instead</button>
      )}
    </div>
  )
}
