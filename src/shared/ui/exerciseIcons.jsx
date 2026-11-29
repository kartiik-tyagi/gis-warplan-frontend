import { SvgIcon } from '@mui/material'

/**
 * Chakravyuh — concentric rings with staggered formation gates.
 * Designed for crisp 18–24px toolbar rendering.
 */
export function ChakravyuIcon(props) {
  return (
    <SvgIcon viewBox="0 0 24 24" {...props}>
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="3.1" />

        <path d="M12 3v3" />
        <path d="M18.36 5.64l-2.12 2.12" />
        <path d="M21 12h-3" />
        <path d="M18.36 18.36l-2.12-2.12" />
        <path d="M12 21v-3" />
        <path d="M5.64 18.36l2.12-2.12" />
        <path d="M3 12h3" />
        <path d="M5.64 5.64l2.12 2.12" />

        <path d="M12 6v2.9" />
        <path d="M18 12h-2.9" />
        <path d="M12 18v-2.9" />
        <path d="M6 12h2.9" />
      </g>
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </SvgIcon>
  )
}

/**
 * Pair of dice — two rounded faces with classic pips, lightly offset.
 */
export function DiceIcon(props) {
  return (
    <SvgIcon viewBox="0 0 24 24" {...props}>
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Left die */}
        <rect x="1.9" y="4.2" width="11.4" height="11.4" rx="2" />
        {/* Right die */}
        <rect x="10.7" y="8.4" width="11.4" height="11.4" rx="2" />
      </g>

      {/* Left die: four */}
      <g fill="currentColor">
        <circle cx="4.7" cy="7" r="0.85" />
        <circle cx="10.5" cy="7" r="0.85" />
        <circle cx="4.7" cy="12.8" r="0.85" />
        <circle cx="9.4" cy="12.8" r="0.85" />
      </g>

      {/* Right die: three */}
      <g fill="currentColor">
        <circle cx="13.5" cy="11.2" r="0.85" />
        <circle cx="16.4" cy="14.1" r="0.85" />
        <circle cx="19.3" cy="17" r="0.85" />
      </g>
    </SvgIcon>
  )
}
