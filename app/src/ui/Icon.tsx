import type { ReactNode } from 'react'

/**
 * One small inline icon set so icons look the same on every device (the earlier
 * Unicode glyphs rendered differently per platform). All icons are decorative:
 * pair them with visible text or an aria-label on the control.
 */
const paths: Record<string, ReactNode> = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-6h4v6" /></>,
  message: <path d="M4 5h16v11H9l-5 4z" />,
  repeat: <><path d="m17 2 4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="m7 22-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M17.5 14.5c2.2.3 3.6 1.8 4 4.5" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.4 4-6.5 8-6.5s7.2 2.1 8 6.5" /></>,
  book: <><path d="M4 5.500C4 4.1 5.1 3 6.5 3H20v15H6.500A2.5 2.5 0 0 0 4 20.500z" /><path d="M4 20.500C4 19.1 5.1 18 6.5 18H20v3H6.500A2.5 2.5 0 0 1 4 20.500z" /></>,
  bookOpen: <><path d="M12 6c-2-1.5-4.5-2-8-2v14c3.5 0 6 .500 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .500-8 2z" /><path d="M12 6v14" /></>,
  lightbulb: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.800c.700.6 1.1 1.3 1.1 2.200h5c0-.900.4-1.6 1.1-2.200A6 6 0 0 0 12 3z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .300 1.800l.100.100a2 2 0 1 1-2.8 2.800l-.100-.100a1.7 1.7 0 0 0-1.8-.300 1.7 1.7 0 0 0-1 1.500V21a2 2 0 1 1-4 0v-.100a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.300l-.100.100a2 2 0 1 1-2.8-2.800l.100-.100a1.7 1.7 0 0 0 .300-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.100a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.300-1.800l-.100-.100a2 2 0 1 1 2.8-2.800l.100.100a1.7 1.7 0 0 0 1.8.300H9a1.7 1.7 0 0 0 1-1.500V3a2 2 0 1 1 4 0v.100a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.300l.100-.100a2 2 0 1 1 2.8 2.800l-.100.100a1.7 1.7 0 0 0-.300 1.800V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.100a1.7 1.7 0 0 0-1.5 1z" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v9h14v-9M12 8v13" /><path d="M12 8C10.5 4 6.5 4 7 6.5 7.3 8 9.5 8 12 8zM12 8c1.5-4 5.5-4 5-1.500C16.7 8 14.5 8 12 8z" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.500L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  chevronRight: <path d="m9 5 7 7-7 7" />,
  chevronDown: <path d="m5 9 7 7 7-7" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  sparkles: <><path d="M12 3l1.8 4.700L18.5 9.500l-4.7 1.800L12 16l-1.8-4.700L5.5 9.500l4.7-1.800z" /><path d="M19 15l.800 2.200L22 18l-2.2.800L19 21l-.800-2.200L16 18l2.2-.800zM5 3l.600 1.700L7.3 5.3 5.6 5.9 5 7.600l-.600-1.700L2.7 5.300l1.7-.600z" /></>,
  mapPin: <><path d="M12 21s-7-6.2-7-11.500a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  star: <path d="m12 3 2.7 5.7 6.3.800-4.6 4.4 1.2 6.200L12 17.100l-5.6 3 1.2-6.200L3 9.500l6.3-.800z" />,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  share: <><path d="M12 15V3M8 7l4-4 4 4" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></>,
  more: <><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  download: <><path d="M12 3v12M7 11l5 5 5-5" /><path d="M5 21h14" /></>,
  vote: <><path d="m9 11 3 3 7-7" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></>,
  cake: <><path d="M4 21h16M5 21v-8h14v8M5 16c2 1.5 3 1.5 4.7 0 1.6 1.5 3 1.5 4.6 0 1.7 1.5 2.7 1.5 4.7 0" /><path d="M12 13V9M12 6.500c-1-1.2-.500-2.2 0-3 .500.8 1 1.8 0 3z" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  crown: <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" />,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></>,
  heart: <path d="M12 20.500S3.5 15.5 3.5 9.300A4.3 4.3 0 0 1 12 7.500a4.3 4.3 0 0 1 8.5 1.800c0 6.2-8.5 11.2-8.5 11.200z" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.500v.500" /></>,
}

export type IconName = keyof typeof paths

export function Icon({ name, size = 20, filled = false, className }: { name: IconName; size?: number; filled?: boolean; className?: string }) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  )
}
