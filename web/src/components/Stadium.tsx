/** A full ground at night, drawn in shades of the batting side's colour. Never lighter than white text needs. `lightsAt` moves the floodlights down, because a short header shows only the lower part. */
export function Stadium({ lightsAt = 0 }: { lightsAt?: number }) {
  const lights = `translate(0 ${lightsAt})`;
  return (
    <svg aria-hidden="true" viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full">
      <defs>
        <pattern id="crowd" width="26" height="20" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="3.4" fill="#fff" opacity=".13" />
          <circle cx="19" cy="15" r="3.4" fill="#000" opacity=".2" />
        </pattern>
        <pattern id="mown" width="150" height="10" patternUnits="userSpaceOnUse" patternTransform="skewX(-28)">
          <rect width="75" height="10" fill="#000" opacity=".13" />
        </pattern>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".13" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id="ground">
          <path d="M-80 520V420Q720 318 1520 420V520Z" />
        </clipPath>
      </defs>
      <path d="M1040 50 760 520H1260ZM1330 50 1090 520H1560Z" transform={lights} className={lightsAt ? 'hidden md:block' : undefined} fill="url(#beam)" />
      {/* Two tiers of stands under a roof, curving round the ground. */}
      <path d="M-20 262Q720 150 1460 262V430H-20Z" fill="var(--team-deep)" opacity=".55" />
      <path d="M-20 262Q720 150 1460 262V330Q720 218-20 330Z" fill="url(#crowd)" />
      <path d="M-20 334Q720 222 1460 334V352Q720 240-20 352Z" fill="#000" opacity=".3" />
      <path d="M-20 352Q720 240 1460 352V440Q720 330-20 440Z" fill="var(--team-deep)" />
      <path d="M-20 352Q720 240 1460 352V440Q720 330-20 440Z" fill="url(#crowd)" />
      <path d="M-20 262Q720 150 1460 262V246Q720 132-20 246Z" fill="#000" opacity=".34" />
      <g clipPath="url(#ground)">
        <path d="M-80 520V420Q720 318 1520 420V520Z" fill="var(--team-deep)" />
        <path d="M-80 520V420Q720 318 1520 420V520Z" fill="url(#mown)" />
      </g>
      {[1040, 1330].map((x) => (
        <g key={x} transform={lights} className="hidden md:block">
          <path d={`M${x - 4} 90h8l5 180h-18z`} fill="#000" opacity=".45" />
          <rect x={x - 62} y="22" width="124" height="70" rx="6" fill="#000" opacity=".5" />
          {[0, 1, 2].map((row) =>
            [0, 1, 2, 3, 4].map((column) => <circle key={`${row}${column}`} cx={x - 46 + column * 23} cy={37 + row * 20} r="7.5" fill="#fff6d6" />),
          )}
        </g>
      ))}
    </svg>
  );
}
