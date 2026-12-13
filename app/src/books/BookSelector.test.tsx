import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'jest-axe'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClubBook } from '../lib/books'
import openLibraryFixture from '../lib/bookLookup.fixtures/open-library-search.json'
import { BookSelector } from './BookSelector'
import { StarInput } from './StarRating'
import { noBookChoice, type BookChoice } from './data'

const savedBooks: ClubBook[] = [
  { id: 'b1', title: 'The Synthetic Shelf', authors: ['Ada Example'], publishedDate: '2026', provider: 'manual', createdBy: 'u1' },
  { id: 'b2', title: 'Quiet Rivers', authors: ['Ben Example'], provider: 'manual', createdBy: 'u1' },
]

function Harness({ onChange, initialQuery }: { onChange: (choice: BookChoice) => void; initialQuery?: string }) {
  const [choice, setChoice] = useState<BookChoice>(noBookChoice)
  return (
    <form>
      <BookSelector
        idPrefix="test"
        books={savedBooks}
        choice={choice}
        initialQuery={initialQuery}
        onChoiceChange={(next) => { setChoice(next); onChange(next) }}
      />
    </form>
  )
}

function stubLookup(response: unknown, ok = true) {
  const fetchMock = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 503, json: async () => response })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

describe('BookSelector', () => {
  it('shows the club’s saved matches as you type and lets you pick one', async () => {
    stubLookup({ docs: [] })
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} />)

    await user.type(screen.getByLabelText('Find a book'), 'synthetic')
    expect(screen.getByRole('heading', { name: 'Already in your club' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Quiet Rivers/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /The Synthetic Shelf/ }))

    expect(onChange).toHaveBeenLastCalledWith({ kind: 'saved', bookId: 'b1' })
    expect(screen.getByRole('button', { name: 'Choose a different book' })).toBeInTheDocument()
  })

  it('finds books on the web and asks for confirmation before anything is saved', async () => {
    const fetchMock = stubLookup(openLibraryFixture)
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} initialQuery="gilead robinson" />)

    expect(screen.getByRole('heading', { name: 'From the web' })).toBeInTheDocument()
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const webList = await waitFor(() => {
      const heading = screen.getByRole('heading', { name: 'From the web' })
      const list = heading.parentElement?.querySelector('ul')
      if (!list) throw new Error('no web results yet')
      return list
    })
    const firstResult = webList.querySelector('button')
    expect(firstResult).not.toBeNull()
    await user.click(firstResult as HTMLButtonElement)

    expect(screen.getByText(/We found this book — look right\?/)).toBeInTheDocument()
    const last = onChange.mock.lastCall?.[0] as BookChoice
    expect(last.kind).toBe('new')
    expect(last.kind === 'new' && last.fromWeb).toBe(true)
    // The full form stays tucked away until the person asks for it.
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Edit details/ }))
    expect(screen.getByLabelText('Title')).toHaveValue(last.kind === 'new' ? last.draft.title : '')
  })

  it('stays calm when the web lookup fails and still offers manual entry', async () => {
    stubLookup({}, false)
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} initialQuery="unfindable book" />)

    expect(await screen.findByText(/couldn’t reach the book search/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Add it yourself/ }))
    expect(screen.getByLabelText('Title')).toHaveValue('unfindable book')
    await user.type(screen.getByLabelText('Author(s)'), 'Ann Writer')
    const last = onChange.mock.lastCall?.[0] as BookChoice
    expect(last).toMatchObject({ kind: 'new', fromWeb: false, draft: { title: 'unfindable book', authors: 'Ann Writer' } })
  })

  it('warns when a hand-typed book looks like one the club already has', async () => {
    stubLookup({ docs: [] })
    const user = userEvent.setup()
    render(<Harness onChange={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: /Add it yourself/ }))
    await user.type(screen.getByLabelText('Title'), 'the synthetic shelf')
    await user.type(screen.getByLabelText('Author(s)'), 'Ada Example')
    expect(screen.getByText(/may already have this book/i)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /different book or edition/i })).not.toBeChecked()
  })

  it('moves from the search box into the results with the arrow keys', async () => {
    stubLookup({ docs: [] })
    const user = userEvent.setup()
    render(<Harness onChange={vi.fn()} />)

    const input = screen.getByLabelText('Find a book')
    await user.click(input)
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: /Quiet Rivers/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: /The Synthetic Shelf/ })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(input).toHaveFocus()
  })

  it('has no obvious accessibility problems', async () => {
    stubLookup({ docs: [] })
    const { container } = render(<Harness onChange={vi.fn()} initialQuery="sy" />)
    expect((await axe(container)).violations).toEqual([])
  })
})

describe('StarInput', () => {
  function Stars() {
    const [value, setValue] = useState(0)
    return <StarInput value={value} onChange={setValue} label="Your rating" />
  }

  it('works like a radio group with mouse and keyboard', async () => {
    const user = userEvent.setup()
    render(<Stars />)

    const group = screen.getByRole('radiogroup', { name: 'Your rating' })
    expect(group).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: '3 stars' }))
    expect(screen.getByRole('radio', { name: '3 stars' })).toBeChecked()

    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '4 stars' })).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(screen.getByRole('radio', { name: '2 stars' })).toBeChecked()
    await user.keyboard('5')
    expect(screen.getByRole('radio', { name: '5 stars' })).toBeChecked()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: '5 stars' })).toBeChecked()
  })
})
