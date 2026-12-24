/** A K whose arm hits a ball into the evening sky. The icons of the installed app are the same drawing. */
export const Logo = () => (
  <svg viewBox="0 0 512 512" aria-hidden="true" className="size-9 shrink-0">
    <defs>
      <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1b1f4b" />
        <stop offset=".48" stopColor="#7a2d5e" />
        <stop offset=".8" stopColor="#ec6a3c" />
        <stop offset="1" stopColor="#ffb648" />
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="128" fill="url(#dusk)" />
    <path d="M166 122V390M166 300 292 196M232 250 350 390" fill="none" stroke="#fff6ea" strokeWidth="66" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="371" cy="134" r="47" fill="#ffc45e" />
    <path d="M350 97q28 36 8 82" fill="none" stroke="#a84a24" strokeWidth="9" strokeLinecap="round" />
  </svg>
);
