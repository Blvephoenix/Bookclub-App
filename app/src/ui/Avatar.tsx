const tones = ['sage', 'peach', 'lilac'] as const

function toneFor(name: string): string {
  let total = 0
  for (const character of name) total += character.charCodeAt(0)
  return tones[total % tones.length]
}

/** A member's photo when they have one, otherwise their initial on a soft colour. */
export function Avatar({ name, photoURL, size = 'medium' }: { name: string; photoURL?: string; size?: 'small' | 'medium' | 'large' | 'xlarge' }) {
  const className = `avatar ui-avatar ui-avatar-${size} ${toneFor(name)}`
  if (photoURL) {
    return <img className={className} src={photoURL} alt="" referrerPolicy="no-referrer" loading="lazy" />
  }
  return <span className={className} aria-hidden="true">{(name.trim().charAt(0) || '?').toUpperCase()}</span>
}
