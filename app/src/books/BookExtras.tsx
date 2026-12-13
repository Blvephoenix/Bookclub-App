import { useState } from 'react'
import { Icon } from '../ui/Icon'
import { AiAssist } from '../ui/AiAssist'
import type { FirebaseServices } from '../lib/firebase/client'
import type { ClubBook } from '../lib/books'
import { buyLinksForBook, configuredBookshopAffiliateId } from '../lib/buyLinks'

/** "Find a copy": links out to a bookshop and to nearby libraries. */
export function FindACopy({ book }: { book: ClubBook }) {
  const links = buyLinksForBook(book, configuredBookshopAffiliateId())
  return (
    <section className="list-card bk-section" aria-labelledby="find-copy-heading">
      <h2 id="find-copy-heading">Find a copy</h2>
      <ul className="bk-buy-links">
        {links.map((link) => (
          <li key={link.id}>
            <a className="button button-outline" href={link.href} target="_blank" rel="noopener noreferrer">
              {link.label} <Icon name="external" size={16} /><span className="visually-hidden"> (opens in a new tab)</span>
            </a>
            <span className="bk-quiet">{link.note}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function QuestionList({ questions, bookTitle }: { questions: string[]; bookTitle: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copy() {
    const text = [`Discussion questions for “${bookTitle}”`, '', ...questions.map((question, index) => `${index + 1}. ${question}`)].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  if (questions.length === 0) return <p>No questions came back this time. Please try again.</p>
  return (
    <>
      <ol className="bk-question-list">
        {questions.map((question, index) => <li key={`${index}-${question}`}>{question}</li>)}
      </ol>
      <div className="bk-inline-actions">
        <button className="button button-outline" type="button" onClick={() => void copy()}><Icon name="copy" size={16} /> Copy questions</button>
        <span role="status" className="bk-quiet">
          {copyState === 'copied' && 'Copied — paste them into a message or document.'}
          {copyState === 'failed' && 'Copying didn’t work here. Select the questions and copy them by hand.'}
        </span>
      </div>
    </>
  )
}

/** AI-written discussion questions for the book. */
export function DiscussionQuestions({ services, clubId, book }: { services: FirebaseServices; clubId: string; book: ClubBook }) {
  const [spoilerFree, setSpoilerFree] = useState(true)
  return (
    <section className="list-card bk-section" aria-labelledby="questions-heading">
      <h2 id="questions-heading">Discussion questions</h2>
      <p className="bk-quiet">Need something to get the conversation going? Ask the AI helper for a few questions about this book.</p>
      <label className="bk-check">
        <input type="checkbox" checked={spoilerFree} onChange={(event) => setSpoilerFree(event.target.checked)} />
        <span>No spoilers <span className="bk-quiet">— good if some people haven’t finished yet</span></span>
      </label>
      <AiAssist
        services={services}
        clubId={clubId}
        label="Get discussion questions"
        againLabel="Get new questions"
        request={() => ({ kind: 'discussionQuestions' as const, bookId: book.id, spoilerFree })}
        render={(result) => <QuestionList questions={result.questions} bookTitle={book.title} />}
      />
    </section>
  )
}
