export function SectaryIcon({ size = 18 }: { size?: number; active?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
      <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H18a2 2 0 0 1 2 2v13a3 3 0 0 1-3 3H7.5A2.5 2.5 0 0 1 5 18.5v-13Z" />
      <path d="M8.5 7.5h7M8.5 11h7M8.5 14.5h4.5" />
    </svg>
  )
}
