import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { friendlyError, memberFromData } from '../lib/club'
import { GIFT_LIST_LIMITS, PROFILE_LIST_LIMITS } from '../lib/members'
import { ownProfiles, saveToClubs, type OwnProfile } from '../lib/otherClubs'
import type { AiProfileDraft } from '../lib/ai'
import { useEmailEnabled } from '../lib/notify'
import { AiAssist } from '../ui/AiAssist'
import { Icon } from '../ui/Icon'
import { emptyPersonForm, isEmptyProfile, personFormFrom, PersonFields, personUpdate, sameDetails, type PersonForm } from './profileForm'
import type { PageProps } from './types'

type ProfileForm = PersonForm & { emailReminders: boolean; emailUpdates: boolean; emailBirthdays: boolean }

const emptyForm: ProfileForm = { ...emptyPersonForm, emailReminders: true, emailUpdates: true, emailBirthdays: true }

function mergeUnique(current: string[], additions: string[], max: number): string[] {
  const merged = [...current]
  for (const item of additions) {
    const value = item.trim().slice(0, 80)
    if (value && merged.length < max && !merged.some((existing) => existing.toLowerCase() === value.toLowerCase())) merged.push(value)
  }
  return merged
}

export function MemberProfilePage({ services, club, currentUid }: PageProps) {
  const profileRef = useMemo(() => doc(services.firestore, 'clubs', club.clubId, 'members', currentUid), [club.clubId, currentUid, services.firestore])
  const [form, setForm] = useState<ProfileForm>(emptyForm)
  const [loading, setLoading] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [aiText, setAiText] = useState('')
  const [aiNotice, setAiNotice] = useState(false)
  const emailEnabled = useEmailEnabled(services, club.clubId)
  const [others, setOthers] = useState<OwnProfile[]>([])
  const [everywhereChoice, setEverywhereChoice] = useState<boolean | null>(null)
  const [matchedBefore, setMatchedBefore] = useState(false)
  const [savedEverywhere, setSavedEverywhere] = useState(false)
  // Only on by default when no other profile would lose anything by it.
  const everywhere = everywhereChoice ?? matchedBefore

  useEffect(() => {
    let cancelled = false
    ownProfiles(services, currentUid).then((profiles) => {
      if (cancelled) return
      const here = profiles.find((profile) => profile.clubId === club.clubId)
      const elsewhere = profiles.filter((profile) => profile.clubId !== club.clubId)
      setOthers(elsewhere)
      setMatchedBefore(Boolean(here) && elsewhere.every(({ member }) => isEmptyProfile(personFormFrom(member)) || sameDetails(personFormFrom(member), personFormFrom(here!.member))))
    }, () => undefined)
    return () => { cancelled = true }
  }, [club.clubId, currentUid, services])

  useEffect(() => onSnapshot(profileRef, (snapshot) => {
    if (!snapshot.exists()) {
      setError('We couldn’t find your profile for this club. Try refreshing the page.')
      setLoading(false)
      return
    }
    const member = memberFromData(snapshot.id, snapshot.data())
    // Don't overwrite what the person is typing if the document updates underneath them.
    setForm((current) => (dirty ? current : {
      ...personFormFrom(member),
      emailReminders: member.emailReminders,
      emailUpdates: member.emailUpdates,
      emailBirthdays: member.emailBirthdays,
    }))
    setLoading(false)
  }, () => {
    setError('We couldn’t load your profile. Check your connection and try again.')
    setLoading(false)
  }), [dirty, profileRef])

  function change(patch: Partial<ProfileForm>) {
    setForm((current) => ({ ...current, ...patch }))
    setDirty(true)
    setSaved(false)
  }

  function applyDraft(draft: AiProfileDraft) {
    setForm((current) => ({
      ...current,
      about: current.about || draft.about.slice(0, 500),
      favoriteAuthors: mergeUnique(current.favoriteAuthors, draft.favoriteAuthors, PROFILE_LIST_LIMITS.favoriteAuthors),
      favoriteBooks: mergeUnique(current.favoriteBooks, draft.favoriteBooks, PROFILE_LIST_LIMITS.favoriteBooks),
      genres: mergeUnique(current.genres, draft.genres, PROFILE_LIST_LIMITS.genres),
      hobbies: mergeUnique(current.hobbies, draft.hobbies, PROFILE_LIST_LIMITS.hobbies),
      favoriteTreats: mergeUnique(current.favoriteTreats, draft.favoriteTreats, GIFT_LIST_LIMITS.favoriteTreats),
      favoriteDrinks: mergeUnique(current.favoriteDrinks, draft.favoriteDrinks, GIFT_LIST_LIMITS.favoriteDrinks),
      favoriteStores: mergeUnique(current.favoriteStores, draft.favoriteStores, GIFT_LIST_LIMITS.favoriteStores),
      wishlist: mergeUnique(current.wishlist, draft.wishlist, GIFT_LIST_LIMITS.wishlist),
      giftAvoid: mergeUnique(current.giftAvoid, draft.giftAvoid, GIFT_LIST_LIMITS.giftAvoid),
    }))
    setDirty(true)
    setSaved(false)
    setAiNotice(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const { emailReminders, emailUpdates, emailBirthdays, ...details } = form
      const update = personUpdate(details, 'Please add your name so the club knows who you are.')
      await updateDoc(profileRef, { ...update, emailReminders, emailUpdates, emailBirthdays, profileUpdatedAt: serverTimestamp() })
      if (everywhere && others.length > 0) await saveToClubs(services, others.map((other) => other.clubId), currentUid, update)
      setSavedEverywhere(everywhere && others.length > 0)
      setDirty(false)
      setSaved(true)
      setAiNotice(false)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save your profile. Check your connection and try again.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p role="status" className="field-help">Loading your profile…</p>

  return (
    <div className="page-stack narrow-page wide-narrow">
      <div className="page-header">
        <div>
          <p className="eyebrow">YOUR DETAILS</p>
          <h1>My profile</h1>
          <p className="page-intro">Share as much or as little as you like. Only members of {club.clubName} can see it.</p>
        </div>
        <Link className="button button-outline" to={`/members/${currentUid}`}>See how it looks</Link>
      </div>

      <section className="list-card ai-profile-card">
        <div className="list-card-heading"><h2><Icon name="sparkles" size={20} /> In a hurry? Just tell us about yourself</h2></div>
        <p className="field-help">Write a few sentences — what you like to read, your hobbies, favorite treats — and we’ll fill in the boxes below for you to check.</p>
        <label className="visually-hidden" htmlFor="profile-ai-text">About you, in your own words</label>
        <textarea id="profile-ai-text" rows={3} maxLength={1500} value={aiText} onChange={(event) => setAiText(event.target.value)} placeholder="e.g. I love cozy mysteries and Louise Penny. I garden, quilt, and never say no to dark chocolate or a chai latte…" />
        <AiAssist
          services={services}
          clubId={club.clubId}
          label="Fill in my profile"
          againLabel="Fill in again"
          disabled={aiText.trim().length < 20}
          request={() => ({ kind: 'profileDraft', text: aiText.trim() })}
          onResult={(result) => applyDraft(result.profile)}
        />
        {aiNotice && <p className="info-message" role="status">Done — check the details below, change anything you like, then press Save.</p>}
      </section>

      <form className="profile-sections" onSubmit={(event) => void handleSubmit(event)}>
        <PersonFields form={form} update={(field, value) => change({ [field]: value })} own />

        <section className="form-card">
          <h2 className="form-section-title"><Icon name="mail" size={20} /> Emails</h2>
          <label className="checkbox-label">
            <input type="checkbox" checked={form.emailReminders} onChange={(event) => change({ emailReminders: event.target.checked })} />
            Remind me the day before each gathering
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={form.emailUpdates} onChange={(event) => change({ emailUpdates: event.target.checked })} />
            Tell me about new or changed plans, votes, and a daily round-up of new comments
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={form.emailBirthdays} onChange={(event) => change({ emailBirthdays: event.target.checked })} />
            Tell me a week before someone’s birthday
          </label>
          {emailEnabled === false && <p className="field-help">Emails aren’t switched on yet. Your choices are saved for when they are.</p>}
        </section>

        {others.length > 0 && (
          <section className="form-card">
            <h2 className="form-section-title"><Icon name="users" size={20} /> Your other clubs</h2>
            <label className="checkbox-label">
              <input type="checkbox" checked={everywhere} onChange={(event) => { setEverywhereChoice(event.target.checked); setSaved(false) }} />
              Use these details in {others.length === 1 ? others[0].clubName : `my ${others.length} other clubs`} too
            </label>
            <p className="field-help">{everywhere ? `Saving replaces your profile in ${others.map((other) => other.clubName).join(', ')}.` : 'Each club keeps its own version of your profile.'} Email choices are always separate for each club.</p>
          </section>
        )}

        <div className="sticky-save">
          {error && <p role="alert" className="auth-error">{error}</p>}
          {saved && <p role="status" className="success-message"><Icon name="check" size={16} /> {savedEverywhere ? 'Saved in all your clubs.' : 'Saved. Your club can see your updates.'}</p>}
          <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save my profile'}</button>
        </div>
      </form>
    </div>
  )
}
