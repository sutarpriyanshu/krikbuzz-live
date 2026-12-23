import { useState } from 'react';

const initialsOf = (name: string) => {
  const words = name.split(' ');
  return `${words[0]![0]}${words.length > 1 ? words.at(-1)![0] : ''}`.toUpperCase();
};

interface Props {
  name: string;
  src: string | null;
  className: string;
  initialsSize?: string;
  /** Width divided by height, where the class doesn't decide it. */
  ratio?: number;
}

/** A player's photo, or their initials if there is none. The name always stands next to it, so it has no text of its own. */
export function PlayerPhoto({ name, src, className, initialsSize = 'text-lg', ratio }: Props) {
  const [failed, setFailed] = useState('');
  return (
    <span aria-hidden="true" style={{ aspectRatio: ratio }} className={`rays-card flex shrink-0 items-center justify-center overflow-hidden ${className}`}>
      {src && src !== failed ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} className="size-full object-cover object-[50%_15%]" />
      ) : (
        <span className={`font-display text-[#1f1811] ${initialsSize}`}>{initialsOf(name)}</span>
      )}
    </span>
  );
}

/** The small one in lists. */
export const Avatar = ({ name, src }: { name: string; src: string | null }) => (
  <PlayerPhoto name={name} src={src} className="size-12 rounded-lg border-2 border-edge" />
);
