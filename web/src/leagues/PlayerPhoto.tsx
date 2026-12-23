import { useEffect, useState } from 'react';

const initialsOf = (name: string) => {
  const words = name.split(' ');
  return `${words[0]![0]}${words.length > 1 ? words.at(-1)![0] : ''}`.toUpperCase();
};

// Wikimedia refuses pictures for some seconds when one network asks for many, such as a full room on one Wi-Fi.
const RETRY_AFTER_MS = [5_000, 12_000, 30_000];

interface Props {
  name: string;
  src: string | null;
  className: string;
  initialsSize?: string;
  /** Width divided by height, where the class doesn't decide it. */
  ratio?: number;
}

/** A player's photo, or their initials if there is none. The name always stands next to it, so it has no text of its own. */
export const PlayerPhoto = (props: Props) => <Picture key={props.src} {...props} />;

function Picture({ name, src, className, initialsSize = 'text-lg', ratio }: Props) {
  const [{ failures, waiting }, setTry] = useState({ failures: 0, waiting: false });

  useEffect(() => {
    const delay = RETRY_AFTER_MS[failures - 1];
    if (!waiting || delay === undefined) return;
    // Spread out, so a whole list doesn't come back at the same moment.
    const timer = setTimeout(() => setTry({ failures, waiting: false }), delay * (1 + Math.random() / 2));
    return () => clearTimeout(timer);
  }, [failures, waiting]);

  return (
    <span aria-hidden="true" style={{ aspectRatio: ratio }} className={`rays-card flex shrink-0 items-center justify-center overflow-hidden ${className}`}>
      {src && !waiting ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setTry({ failures: failures + 1, waiting: true })}
          className="size-full object-cover object-[50%_15%]"
        />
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
