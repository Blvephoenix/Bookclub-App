import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { deleteField, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { onlineBookLookup } from '../lib/bookLookup'
import { friendlyError, memberFromData, MONTH_NAMES } from '../lib/club'
import { daysInBirthdayMonth, GIFT_LIST_LIMITS, isValidBirthday, PROFILE_LIST_LIMITS } from '../lib/members'
import type { AiProfileDraft } from '../lib/ai'
import { useEmailEnabled } from '../lib/notify'
import { AiAssist } from '../ui/AiAssist'
import { Icon } from '../ui/Icon'
import { TagInput, type TagSuggestion } from '../ui/TagInput'
import type { PageProps } from './types'

type ProfileForm = {
  displayName: string
  about: string
  sharedLocationLabel: string
  favoriteAuthors: string[]
  favoriteBooks: string[]
  genres: string[]
  hobbies: string[]
  birthdayMonth: string
  birthdayDay: string
  favoriteTreats: string[]
  favoriteDrinks: string[]
  favoriteStores: string[]
  wishlist: string[]
  giftAvoid: string[]
  emailReminders: boolean
  emailUpdates: boolean
}

const emptyForm: ProfileForm = {
  displayName: '', about: '', sharedLocationLabel: '', favoriteAuthors: [], favoriteBooks: [], genres: [], hobbies: [],
  birthdayMonth: '', birthdayDay: '', favoriteTreats: [], favoriteDrinks: [], favoriteStores: [], wishlist: [], giftAvoid: [],
  emailReminders: true,
  emailUpdates: true,
}

// Live lookups for the type-ahead fields. Module-level so they are stable between renders.
async function suggestAuthors(query: string, signal: AbortSignal): Promise<TagSuggestion[]> {
  return (await onlineBookLookup.searchAuthors(query, signal)).map((name) => ({ value: name }))
}

async function suggestBooks(query: string, signal: AbortSignal): Promise<TagSuggestion[]> {
  const results = await onlineBookLookup.search(query, signal)
  return results.map((result) => ({
    value: result.form.title.slice(0, 80),
    detail: [result.form.authors, result.form.publishedDate].filter(Boolean).join(' · '),
    imageURL: result.form.coverURL || undefined,
  }))
}

const GENRES = ['Mystery', 'Thriller', 'Historical fiction', 'Literary fiction', 'Romance', 'Fantasy', 'Science fiction', 'Memoir', 'Biography', 'Christian fiction', 'Devotional', 'History', 'Classics', 'Humor', 'Poetry', 'Self-help', 'Young adult', 'Cozy mystery', 'Nonfiction', 'Short stories']

async function suggestGenres(query: string): Promise<TagSuggestion[]> {
  const term = query.toLowerCase()
  return GENRES.filter((genre) => genre.toLowerCase().includes(term)).map((value) => ({ value }))
}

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

  useEffect(() => onSnapshot(profileRef, (snapshot) => {
    if (!snapshot.exists()) {
      setError('We couldn’t find your profile for this club. Try refreshing the page.')
      setLoading(false)
      return
    }
    const member = memberFromData(snapshot.id, snapshot.data())
    // Don't overwrite what the person is typing if the document updates underneath them.
    setForm((current) => (dirty ? current : {
      displayName: member.displayName === 'Book club member' ? '' : member.displayName,
      about: member.about,
      sharedLocationLabel: member.sharedLocationLabel ?? '',
      favoriteAuthors: member.favoriteAuthors,
      favoriteBooks: member.favoriteBooks,
      genres: member.genres,
      hobbies: member.hobbies,
      birthdayMonth: member.birthdayMonth ? String(member.birthdayMonth) : '',
      birthdayDay: member.birthdayDay ? String(member.birthdayDay) : '',
      favoriteTreats: member.favoriteTreats,
      favoriteDrinks: member.favoriteDrinks,
      favoriteStores: member.favoriteStores,
      wishlist: member.wishlist,
      giftAvoid: member.giftAvoid,
      emailReminders: member.emailReminders,
      emailUpdates: member.emailUpdates,
    }))
    setLoading(false)
  }, () => {
    setError('We couldn’t load your profile. Check your connection and try again.')
    setLoading(false)
  }), [dirty, profileRef])

  function update<Field extends keyof ProfileForm>(field: Field, value: ProfileForm[Field]) {
    setForm((current) => ({ ...current, [field]: value }))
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
      const displayName = form.displayName.trim()
      if (!displayName) throw new Error('Please add your name so the club knows who you are.')
      const month = form.birthdayMonth ? Number(form.birthdayMonth) : 0
      const day = form.birthdayDay ? Number(form.birthdayDay) : 0
      if ((month && !day) || (!month && day)) throw new Error('Choose both a month and a day for your birthday, or leave both blank.')
      if (month && !isValidBirthday(month, day)) throw new Error('That birthday isn’t a real date. Please check the day.')

      await updateDoc(profileRef, {
        displayName: displayName.slice(0, 80),
        about: form.about.trim().slice(0, 500),
        sharedLocationLabel: form.sharedLocationLabel.trim().slice(0, 100),
        favoriteAuthors: form.favoriteAuthors,
        favoriteBooks: form.favoriteBooks,
        genres: form.genres,
        hobbies: form.hobbies,
        birthdayMonth: month || deleteField(),
        birthdayDay: day || deleteField(),
        favoriteTreats: form.favoriteTreats,
        favoriteDrinks: form.favoriteDrinks,
        favoriteStores: form.favoriteStores,
        wishlist: form.wishlist,
        giftAvoid: form.giftAvoid,
        emailReminders: form.emailReminders,
        emailUpdates: form.emailUpdates,
        profileUpdatedAt: serverTimestamp(),
      })
      setDirty(false)
      setSaved(true)
      setAiNotice(false)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save your profile. Check your connection and try again.'))
    } finally {
      setSaving(false)
    }
  }

  const maxDay = form.birthdayMonth ? daysInBirthdayMonth(Number(form.birthdayMonth)) : 31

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
        <section className="form-card">
          <h2 className="form-section-title">About you</h2>
          <label htmlFor="profile-display-name">Your name</label>
          <input id="profile-display-name" autoComplete="name" maxLength={80} required value={form.displayName} onChange={(event) => update('displayName', event.target.value)} />
          <label htmlFor="profile-about">A little about you <span className="optional-label">OPTIONAL</span></label>
          <textarea id="profile-about" maxLength={500} rows={3} value={form.about} onChange={(event) => update('about', event.target.value)} placeholder="A few words the club would enjoy knowing" />
          <label htmlFor="profile-location">Town or area <span className="optional-label">OPTIONAL</span></label>
          <input id="profile-location" maxLength={100} value={form.sharedLocationLabel} onChange={(event) => update('sharedLocationLabel', event.target.value)} placeholder="e.g. North side of town" />
          <p className="field-help">Just a general area — please don’t enter your home address.</p>
        </section>

        <section className="form-card">
          <h2 className="form-section-title"><Icon name="gift" size={20} /> Gift ideas</h2>
          <p className="field-help">Help your friends pick something you’ll love for birthdays, Christmas, and gift exchanges.</p>
          <fieldset className="birthday-fieldset">
            <legend>Birthday <span className="optional-label">OPTIONAL</span></legend>
            <div className="birthday-row">
              <div>
                <label htmlFor="profile-birthday-month">Month</label>
                <select id="profile-birthday-month" value={form.birthdayMonth} onChange={(event) => update('birthdayMonth', event.target.value)}>
                  <option value="">—</option>
                  {MONTH_NAMES.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="profile-birthday-day">Day</label>
                <select id="profile-birthday-day" value={form.birthdayDay} onChange={(event) => update('birthdayDay', event.target.value)}>
                  <option value="">—</option>
                  {Array.from({ length: maxDay }, (_, index) => index + 1).map((day) => <option key={day} value={day}>{day}</option>)}
                </select>
              </div>
            </div>
            <p className="field-help">No year needed — your age stays your secret.</p>
          </fieldset>
          <TagInput label="Favorite treats" tone="peach" values={form.favoriteTreats} onChange={(values) => update('favoriteTreats', values)} maxItems={GIFT_LIST_LIMITS.favoriteTreats} placeholder="e.g. Reese’s, dark chocolate, lemon bars" hint="Candy bars, snacks, baked goods — type one and press Enter." />
          <TagInput label="Favorite drinks" tone="peach" values={form.favoriteDrinks} onChange={(values) => update('favoriteDrinks', values)} maxItems={GIFT_LIST_LIMITS.favoriteDrinks} placeholder="e.g. chai latte, Diet Coke" />
          <TagInput label="Favorite shops and restaurants" values={form.favoriteStores} onChange={(values) => update('favoriteStores', values)} maxItems={GIFT_LIST_LIMITS.favoriteStores} placeholder="Handy for gift cards" />
          <TagInput label="Wish list" tone="lilac" values={form.wishlist} onChange={(values) => update('wishlist', values)} maxItems={GIFT_LIST_LIMITS.wishlist} placeholder="Things you’d love to receive" />
          <TagInput label="Please avoid" tone="warn" values={form.giftAvoid} onChange={(values) => update('giftAvoid', values)} maxItems={GIFT_LIST_LIMITS.giftAvoid} placeholder="Allergies, scents, things you have plenty of" />
        </section>

        <section className="form-card">
          <h2 className="form-section-title"><Icon name="bookOpen" size={20} /> Reading and interests</h2>
          <TagInput label="Favorite authors" values={form.favoriteAuthors} onChange={(values) => update('favoriteAuthors', values)} maxItems={PROFILE_LIST_LIMITS.favoriteAuthors} suggest={suggestAuthors} splitOnCommas={false} placeholder="Start typing a name…" hint="Suggestions appear as you type." />
          <TagInput label="Favorite books" values={form.favoriteBooks} onChange={(values) => update('favoriteBooks', values)} maxItems={PROFILE_LIST_LIMITS.favoriteBooks} suggest={suggestBooks} splitOnCommas={false} placeholder="Start typing a title…" />
          <TagInput label="Favorite genres" values={form.genres} onChange={(values) => update('genres', values)} maxItems={PROFILE_LIST_LIMITS.genres} suggest={suggestGenres} placeholder="e.g. Mystery, historical fiction" />
          <TagInput label="Hobbies and interests" tone="lilac" values={form.hobbies} onChange={(values) => update('hobbies', values)} maxItems={PROFILE_LIST_LIMITS.hobbies} placeholder="e.g. Gardening, quilting, hiking" />
        </section>

        <section className="form-card">
          <h2 className="form-section-title"><Icon name="mail" size={20} /> Emails</h2>
          <label className="checkbox-label">
            <input type="checkbox" checked={form.emailReminders} onChange={(event) => update('emailReminders', event.target.checked)} />
            Remind me the day before each gathering
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={form.emailUpdates} onChange={(event) => update('emailUpdates', event.target.checked)} />
            Tell me about new or changed plans, votes, and a daily round-up of new comments
          </label>
          {emailEnabled === false && <p className="field-help">Emails aren’t switched on yet. Your choices are saved for when they are.</p>}
        </section>

        <div className="sticky-save">
          {error && <p role="alert" className="auth-error">{error}</p>}
          {saved && <p role="status" className="success-message"><Icon name="check" size={16} /> Saved. Your club can see your updates.</p>}
          <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save my profile'}</button>
        </div>
      </form>
    </div>
  )
}
