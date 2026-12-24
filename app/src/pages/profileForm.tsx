import { deleteField } from 'firebase/firestore'
import { onlineBookLookup } from '../lib/bookLookup'
import { MONTH_NAMES, type ClubMember } from '../lib/club'
import { daysInBirthdayMonth, GIFT_LIST_LIMITS, isValidBirthday, PROFILE_LIST_LIMITS } from '../lib/members'
import { Icon } from '../ui/Icon'
import { TagInput, type TagSuggestion } from '../ui/TagInput'

/** Everything about a person that their club can see. Used for one's own profile and for pages organizers keep for others. */
export type PersonForm = {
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
}

export const emptyPersonForm: PersonForm = {
  displayName: '', about: '', sharedLocationLabel: '', favoriteAuthors: [], favoriteBooks: [], genres: [], hobbies: [],
  birthdayMonth: '', birthdayDay: '', favoriteTreats: [], favoriteDrinks: [], favoriteStores: [], wishlist: [], giftAvoid: [],
}

export function personFormFrom(member: ClubMember): PersonForm {
  return {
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
  }
}

/** Checks the form and returns what to save. `birthday` is null when it was left blank. */
export function normalizePersonForm(form: PersonForm, missingName: string) {
  const displayName = form.displayName.trim()
  if (!displayName) throw new Error(missingName)
  const month = form.birthdayMonth ? Number(form.birthdayMonth) : 0
  const day = form.birthdayDay ? Number(form.birthdayDay) : 0
  if ((month && !day) || (!month && day)) throw new Error('Choose both a month and a day for the birthday, or leave both blank.')
  if (month && !isValidBirthday(month, day)) throw new Error('That birthday isn’t a real date. Please check the day.')
  const { birthdayMonth: _month, birthdayDay: _day, ...rest } = form
  return {
    fields: { ...rest, displayName: displayName.slice(0, 80), about: form.about.trim().slice(0, 500), sharedLocationLabel: form.sharedLocationLabel.trim().slice(0, 100) },
    birthday: month ? { birthdayMonth: month, birthdayDay: day } : null,
  }
}

/** For updating an existing document, where a cleared birthday has to be removed. */
export function personUpdate(form: PersonForm, missingName: string): Record<string, unknown> {
  const { fields, birthday } = normalizePersonForm(form, missingName)
  return { ...fields, ...(birthday ?? { birthdayMonth: deleteField(), birthdayDay: deleteField() }) }
}

/** True when two profiles hold the same details, whatever order the lists are in. */
export function sameDetails(left: PersonForm, right: PersonForm): boolean {
  const normal = (form: PersonForm) => JSON.stringify(Object.keys(emptyPersonForm).map((key) => {
    const value = form[key as keyof PersonForm]
    return Array.isArray(value) ? [...value].sort() : value.trim()
  }))
  return normal(left) === normal(right)
}

export function isEmptyProfile(form: PersonForm): boolean {
  return sameDetails({ ...form, displayName: '' }, emptyPersonForm)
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

/** The fields themselves. `own` words them for the person filling in their own profile. */
export function PersonFields({ form, update, own }: { form: PersonForm; update: <Field extends keyof PersonForm>(field: Field, value: PersonForm[Field]) => void; own: boolean }) {
  const maxDay = form.birthdayMonth ? daysInBirthdayMonth(Number(form.birthdayMonth)) : 31
  return (
    <>
      <section className="form-card">
        <h2 className="form-section-title">{own ? 'About you' : 'About them'}</h2>
        <label htmlFor="profile-display-name">{own ? 'Your name' : 'Name'}</label>
        <input id="profile-display-name" autoComplete={own ? 'name' : 'off'} maxLength={80} required value={form.displayName} onChange={(event) => update('displayName', event.target.value)} />
        <label htmlFor="profile-about">{own ? 'A little about you' : 'A little about them'} <span className="optional-label">OPTIONAL</span></label>
        <textarea id="profile-about" maxLength={500} rows={3} value={form.about} onChange={(event) => update('about', event.target.value)} placeholder="A few words the club would enjoy knowing" />
        <label htmlFor="profile-location">Town or area <span className="optional-label">OPTIONAL</span></label>
        <input id="profile-location" maxLength={100} value={form.sharedLocationLabel} onChange={(event) => update('sharedLocationLabel', event.target.value)} placeholder="e.g. North side of town" />
        <p className="field-help">Just a general area — please don’t enter {own ? 'your' : 'a'} home address.</p>
      </section>

      <section className="form-card">
        <h2 className="form-section-title"><Icon name="gift" size={20} /> Gift ideas</h2>
        <p className="field-help">{own ? 'Help your friends pick something you’ll love for birthdays, Christmas, and gift exchanges.' : 'What you know so far. You can add more any time.'}</p>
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
          <p className="field-help">{own ? 'No year needed — your age stays your secret.' : 'No year needed.'}</p>
        </fieldset>
        <TagInput label="Favorite treats" tone="peach" values={form.favoriteTreats} onChange={(values) => update('favoriteTreats', values)} maxItems={GIFT_LIST_LIMITS.favoriteTreats} placeholder="e.g. Reese’s, dark chocolate, lemon bars" hint="Candy bars, snacks, baked goods — type one and press Enter." />
        <TagInput label="Favorite drinks" tone="peach" values={form.favoriteDrinks} onChange={(values) => update('favoriteDrinks', values)} maxItems={GIFT_LIST_LIMITS.favoriteDrinks} placeholder="e.g. chai latte, Diet Coke" />
        <TagInput label="Favorite shops and restaurants" values={form.favoriteStores} onChange={(values) => update('favoriteStores', values)} maxItems={GIFT_LIST_LIMITS.favoriteStores} placeholder="Handy for gift cards" />
        <TagInput label="Wish list" tone="lilac" values={form.wishlist} onChange={(values) => update('wishlist', values)} maxItems={GIFT_LIST_LIMITS.wishlist} placeholder={own ? 'Things you’d love to receive' : 'Things they’d love to receive'} />
        <TagInput label="Please avoid" tone="warn" values={form.giftAvoid} onChange={(values) => update('giftAvoid', values)} maxItems={GIFT_LIST_LIMITS.giftAvoid} placeholder={own ? 'Allergies, scents, things you have plenty of' : 'Scents, things they have plenty of'} />
      </section>

      <section className="form-card">
        <h2 className="form-section-title"><Icon name="bookOpen" size={20} /> Reading and interests</h2>
        <TagInput label="Favorite authors" values={form.favoriteAuthors} onChange={(values) => update('favoriteAuthors', values)} maxItems={PROFILE_LIST_LIMITS.favoriteAuthors} suggest={suggestAuthors} splitOnCommas={false} placeholder="Start typing a name…" hint="Suggestions appear as you type." />
        <TagInput label="Favorite books" values={form.favoriteBooks} onChange={(values) => update('favoriteBooks', values)} maxItems={PROFILE_LIST_LIMITS.favoriteBooks} suggest={suggestBooks} splitOnCommas={false} placeholder="Start typing a title…" />
        <TagInput label="Favorite genres" values={form.genres} onChange={(values) => update('genres', values)} maxItems={PROFILE_LIST_LIMITS.genres} suggest={suggestGenres} placeholder="e.g. Mystery, historical fiction" />
        <TagInput label="Hobbies and interests" tone="lilac" values={form.hobbies} onChange={(values) => update('hobbies', values)} maxItems={PROFILE_LIST_LIMITS.hobbies} placeholder="e.g. Gardening, quilting, hiking" />
      </section>
    </>
  )
}
