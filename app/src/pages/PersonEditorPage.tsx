import { useState, type FormEvent } from 'react'
import { addDoc, collection, deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { canManageClub, friendlyError, useClubPeople, type ClubMember } from '../lib/club'
import { Icon } from '../ui/Icon'
import { emptyPersonForm, normalizePersonForm, personFormFrom, PersonFields, type PersonForm } from './profileForm'
import type { PageProps } from './types'

const MISSING_NAME = 'Please add their name.'

function PersonEditor({ services, club, currentUid, existing }: PageProps & { existing: ClubMember | null }) {
  const navigate = useNavigate()
  const [form, setForm] = useState<PersonForm>(() => (existing ? personFormFrom(existing) : emptyPersonForm))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const { fields, birthday } = normalizePersonForm(form, MISSING_NAME)
      const people = collection(services.firestore, 'clubs', club.clubId, 'people')
      let id = existing?.uid
      if (id) {
        await updateDoc(doc(people, id), { ...fields, ...(birthday ?? { birthdayMonth: deleteField(), birthdayDay: deleteField() }), updatedAt: serverTimestamp() })
      } else {
        id = (await addDoc(people, { ...fields, ...birthday, addedBy: currentUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })).id
      }
      navigate(`/members/${id}`)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save this page. Please try again.'))
      setSaving(false)
    }
  }

  return (
    <form className="profile-sections" onSubmit={(event) => void submit(event)}>
      <PersonFields form={form} own={false} update={(field, value) => setForm((current) => ({ ...current, [field]: value }))} />
      <div className="sticky-save">
        {error && <p role="alert" className="auth-error">{error}</p>}
        <Link className="button button-outline" to={existing ? `/members/${existing.uid}` : '/members'}>Cancel</Link>
        <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Saving…' : existing ? 'Save changes' : 'Add to the club'}</button>
      </div>
    </form>
  )
}

/** Organizers: a page for someone who won't be signing up themself. */
export function PersonEditorPage(props: PageProps) {
  const { services, club } = props
  const { personId } = useParams()
  const people = useClubPeople(services, club.clubId)
  const existing = personId ? people?.find((person) => person.uid === personId) ?? null : null
  const back = <Link className="text-link back-link" to={personId ? `/members/${personId}` : '/members'}><Icon name="arrowLeft" size={14} /> {personId ? 'Back' : 'All members'}</Link>

  if (!canManageClub(club)) return <div className="page-stack">{back}<p className="auth-error" role="alert">Only the club’s organizers can do this.</p></div>
  if (personId && people === null) return <p role="status" className="field-help">Loading…</p>
  if (personId && !existing) return <div className="page-stack">{back}<p className="auth-error" role="alert">We couldn’t find that page. It may have been removed.</p></div>

  return (
    <div className="page-stack narrow-page wide-narrow">
      {back}
      <div className="page-header">
        <div>
          <p className="eyebrow">NOT ON LITSYNC</p>
          <h1>{existing ? `Edit ${existing.displayName.split(' ')[0]}’s page` : 'Add someone without an account'}</h1>
          <p className="page-intro">For people who won’t be signing up. The club still gets their birthday and gift ideas, and if they join one day, they can take the page over.</p>
        </div>
      </div>
      <p className="privacy-note"><Icon name="info" size={16} /> Only add what they’d be happy for the whole club to know. Please leave out health details.</p>
      <PersonEditor key={personId ?? 'new'} {...props} existing={existing} />
    </div>
  )
}
