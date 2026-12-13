/** Shows text as written, turning any web addresses into links that open in a new tab. */
export function LinkedText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g)
  return (
    <>
      {parts.map((part, index) => {
        if (index % 2 === 0) return part
        const trailing = /[.,;:!?)\]]+$/.exec(part)?.[0] ?? ''
        const href = trailing ? part.slice(0, -trailing.length) : part
        return <span key={index}><a className="ev-inline-link" href={href} target="_blank" rel="noopener noreferrer">{href}</a>{trailing}</span>
      })}
    </>
  )
}
