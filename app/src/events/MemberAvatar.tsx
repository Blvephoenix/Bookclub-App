import type { ClubMember } from '../lib/club'

/** A small round photo, or the member's initial when they have no photo. Decorative: the name is always shown next to it. */
export function MemberAvatar({ member }: { member: Pick<ClubMember, 'displayName' | 'photoURL'> }) {
  return member.photoURL
    ? <img className="ev-avatar" src={member.photoURL} alt="" referrerPolicy="no-referrer" loading="lazy" />
    : <span className="ev-avatar" aria-hidden="true">{member.displayName.trim().charAt(0).toUpperCase() || '?'}</span>
}
