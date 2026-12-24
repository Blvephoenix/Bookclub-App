import { Link } from 'react-router-dom'
import { LEGAL, legalPagesReady, privacyPolicy, termsOfUse, type LegalDocument } from '../legal/content'
import { Icon } from '../ui/Icon'

const documents: Record<string, LegalDocument> = { '/privacy': privacyPolicy, '/terms': termsOfUse }

/** The document at this address, or null (always null until the owner has approved them). */
export function legalDocumentAt(pathname: string): LegalDocument | null {
  return legalPagesReady ? documents[pathname.replace(/\/$/, '')] ?? null : null
}

export function LegalPage({ document }: { document: LegalDocument }) {
  return (
    <main className="legal-page">
      <Link className="text-link back-link" to="/"><Icon name="arrowLeft" size={14} /> LitSync</Link>
      <h1>{document.title}</h1>
      <p className="field-help">Last updated {LEGAL.updated}</p>
      <p>{document.intro}</p>
      {document.sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {section.list && <ul>{section.list.map((item) => <li key={item}>{item}</li>)}</ul>}
        </section>
      ))}
    </main>
  )
}

/** Links to both documents. Renders nothing until they are approved. */
export function LegalLinks() {
  if (!legalPagesReady) return null
  return <span className="legal-links"><Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link></span>
}
