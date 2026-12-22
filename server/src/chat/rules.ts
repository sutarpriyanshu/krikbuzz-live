/**
 * Plain checks for blatant abuse, in English and romanised Hindi. They cost nothing, catch the worst
 * messages before any AI is asked, and keep the chat safe when the AI is unavailable.
 */
const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

/** Always abusive, whatever surrounds them. */
const SLURS = [
  'nigger', 'nigga', 'faggot', 'retard', 'whore', 'slut', 'cunt', 'motherfucker', 'cocksucker',
  'madarchod', 'maderchod', 'madarchot', 'behenchod', 'bhenchod', 'behnchod', 'bhosdike', 'bhosdika', 'bhosadike',
  'chutiya', 'chutiye', 'chutia', 'gandu', 'gaandu', 'harami', 'haramkhor', 'haramzada', 'lavde', 'lodu',
];

/** Swearing, blocked even when it isn't aimed at anyone, because families watch. Allows masked letters. */
const SWEARING = [
  /\b(mother|mutha|cluster)?f+[u*]+[c*]*k+(e+d|e+r+s?|i+n+g*|s|u|you|off|all|this|that)?\b/,
  /\bfck(ing|ed|er)?\b/,
  /\b(bull|horse|dip)?s+h+i+t+(s|ty|tier|tiest|e|head|show)?\b/,
  /\bs(\*\*|h\*|\*i)t(ty)?\b/,
  /\b(b[i*]tch(es|y)?|a(ss|\*\*) ?holes?|bastards?|dickheads?|wankers?)\b/,
];

/** Fine in "what an insane shot", but not when aimed at someone. */
const INSULTS =
  'idiots?|idiotic|morons?|stupid|dumb|dumbass|losers?|trash|garbage|pathetic|worthless|scum|pigs?|dogs?|clowns?';

const PATTERNS = [
  // Doubled letters are allowed, so "chuuutiya" is caught too.
  new RegExp(`\\b(${SLURS.map((word) => word.split('').join('+') + '+').join('|')})(s|es)?\\b`),
  ...SWEARING,
  /\bkill (your ?self|ur ?self|you|u)\b/,
  /\bkys\b/,
  /\b(go|please|should) (and )?die\b(?! down)/,
  /\bi (will|ll|am going to|gonna) (kill|rape|murder|stab) (you|u|him|her)\b/,
  /\brape\b/,
  new RegExp(`\\b(you|u|ur|youre|you are|you all are)( (such|a|an|all|so|really|just|fucking|bloody|absolute|total|complete)){0,4} (${INSULTS})\\b`),
];

export function normalise(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/['’]/g, '')
    .replace(/[013457@$!]+(?=\p{L})/gu, (run) => [...run].map((c) => LOOKALIKES[c]).join(''))
    .replace(/\bu r\b/g, 'you are')
    // Joins spaced-out words such as "i d i o t" and "f.u.c.k".
    .replace(/\b(?:\p{L}[\s._-]+){2,}\p{L}\b/gu, (letters) => letters.replace(/[\s._-]/g, ''))
    .replace(/[^\p{L}\p{M}\p{N}*]+/gu, ' ')
    .trim();
}

export function breaksRules(text: string): boolean {
  const plain = normalise(text);
  return PATTERNS.some((pattern) => pattern.test(plain));
}
