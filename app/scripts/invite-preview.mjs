// Invitation links (/join) get their own preview in text messages and emails.
// The page is the same app; only what a messaging app reads from it differs.
// It deliberately says nothing about which club the link is for.
const REPLACEMENTS = [
  [/<title>[^<]*<\/title>/, '<title>You’re invited to a book club on LitSync</title>'],
  [/(<meta name="description" content=")[^"]*"/, '$1Tap to join your book club’s private space on LitSync."'],
  [/(<meta property="og:url" content=")[^"]*"/, '$1https://litsync.club/join"'],
  [/(<meta property="og:title" content=")[^"]*"/, '$1You’re invited to a book club"'],
  [/(<meta property="og:description" content=")[^"]*"/, '$1Tap to join your club’s private space on LitSync. It’s free."'],
  [/(<meta property="og:image" content=")[^"]*"/, '$1https://litsync.club/share/invitation.png"'],
  [/(<meta property="og:image:alt" content=")[^"]*"/, '$1You’re invited to a book club on LitSync."'],
]

export function invitePageHtml(indexHtml) {
  let html = indexHtml
  for (const [pattern, replacement] of REPLACEMENTS) {
    if (!pattern.test(html)) throw new Error(`The invitation preview could not find ${pattern} in index.html.`)
    html = html.replace(pattern, replacement)
  }
  // Invitation links are private, so keep them out of search engines.
  return html.replace('</head>', '  <meta name="robots" content="noindex" />\n  </head>')
}
