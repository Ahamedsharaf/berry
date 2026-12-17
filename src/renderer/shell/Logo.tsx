export function LogoMark({ size = 22, mono = false }: { size?: number; mono?: boolean }) {
  // Orsen Folio mark: two layered sheets; the front sheet carries an abstract F and a folded corner.
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-label="Orsen Folio" role="img">
    <rect x="0" y="0" width="32" height="32" rx="8" fill={mono ? 'currentColor' : 'var(--accent)'} />
    <path d="M11 6.5h10.5a2.5 2.5 0 0 1 2.5 2.5v13" fill="none" stroke={mono ? 'var(--bg)' : 'var(--accent-text)'} strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
    <path d="M8 11.5a2 2 0 0 1 2-2h7.6l3.4 3.4V25a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z" fill={mono ? 'var(--bg)' : 'var(--accent-text)'} />
    <path d="M11.6 23.2v-8.4h5.6M11.6 18.8h4.2" fill="none" stroke={mono ? 'currentColor' : 'var(--accent)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
