export function LogoMark({ size = 22, mono = false }: { size?: number; mono?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 128 128" aria-label="Berry" role="img">
    <rect x="2" y="2" width="124" height="124" rx="28" fill={mono ? 'currentColor' : '#6947EB'} />
    <g transform="translate(19.2 19.2) scale(.7)" fill={mono ? 'var(--bg)' : '#FFFFFF'}>
      <path d="M61 30C56 18 66 7 83 9C86 23 75 32 61 30Z" />
      <circle cx="41" cy="55" r="21" /><circle cx="87" cy="55" r="21" /><circle cx="64" cy="95" r="21" />
    </g>
  </svg>;
}
