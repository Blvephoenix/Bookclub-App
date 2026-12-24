import { Link } from 'react-router-dom'
import { LEGAL, privacyPolicy, termsOfUse, type LegalDocument } from '../legal/content'
import { Icon } from '../ui/Icon'

const documents: Record<string, LegalDocument> = { '/privacy': privacyPolicy, '/terms': termsOfUse }

/** The document at this address, or null. */
export function legalDocumentAt(pathname: string): LegalDocument | null {
  return documents[pathname.replace(/\/$/, '')] ?? null
}

/** Plain text, with the contact address turned into a link. */
function WithContactLink({ text }: { text: string }) {
  const [before, ...after] = text.split(LEGAL.contactEmail)
  if (after.length === 0) return <>{text}</>
  return <>{before}<a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>{after.join(LEGAL.contactEmail)}</>
}

export function LegalPage({ document }: { document: LegalDocument }) {
  const other = document === privacyPolicy ? { to: '/terms', label: termsOfUse.title } : { to: '/privacy', label: privacyPolicy.title }
  return (
    <main className="legal-page">
      <Link className="text-link back-link" to="/"><Icon name="arrowLeft" size={14} /> LitSync</Link>
      <h1>{document.title}</h1>
      <p className="field-help">Last updated {LEGAL.updated}</p>
      <p><WithContactLink text={document.intro} /></p>
      {document.sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.body.map((paragraph) => <p key={paragraph}><WithContactLink text={paragraph} /></p>)}
          {section.list && <ul>{section.list.map((item) => <li key={item}>{item}</li>)}</ul>}
        </section>
      ))}
      <p className="legal-other"><Link to={other.to}>{other.label}</Link></p>
    </main>
  )
}

/** Links to both documents, for footers and the account page. */
export function LegalLinks() {
  return <span className="legal-links"><Link to="/privacy">Privacy policy</Link> · <Link to="/terms">Terms of use</Link></span>
}

/** Shown where people sign in. New tabs, so a half-typed email or an invitation isn't lost. */
export function LegalConsent() {
  return (
    <p className="legal-links">
      By signing in, you agree to the <a href="/terms" target="_blank" rel="noopener">terms of use</a> and <a href="/privacy" target="_blank" rel="noopener">privacy policy</a>.
    </p>
  )
}
