import { shortName } from '../cricket/describe.js';

/** Checks that text written by an AI contains no number or player that isn't in the facts it was given. */

const NUMBER_WORDS: Record<string, string> = {
  zero: '0', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17',
  eighteen: '18', nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70',
  eighty: '80', ninety: '90', hundred: '100', 'half-century': '50', century: '100', 'hat-trick': '3', duck: '0',
};
const WORDS = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|')})(?:s|es|ies)?\\b`, 'g');

/** Every number in the text, written as digits. "41/2 off thirty" gives 41, 2 and 30. */
export function numbersIn(text: string): Set<string> {
  const lower = text.toLowerCase();
  const digits = lower.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? [];
  const words = [...lower.matchAll(WORDS)].map((match) => NUMBER_WORDS[match[1]!]!);
  return new Set([...digits.map((d) => String(Number(d.replaceAll(',', '')))), ...words]);
}

const wordsIn = (text: string) => new Set(text.match(/\p{L}+/gu) ?? []);

/** Short names of the given players or teams that appear in the text. They are unique among our teams. */
export function namesIn(text: string, names: string[]): Set<string> {
  const words = wordsIn(text);
  return new Set(names.map(shortName).filter((name) => words.has(name)));
}

/** Every word of the text that is part of a player's or team's name, such as a surname that several players share. */
export function nameWordsIn(text: string, names: string[]): Set<string> {
  const words = wordsIn(text);
  return new Set(names.flatMap((name) => name.split(' ')).filter((word) => words.has(word)));
}

export function isGrounded(text: string, facts: string, names: string[]): boolean {
  const knownNumbers = numbersIn(facts);
  const knownNames = nameWordsIn(facts, names);
  return (
    [...numbersIn(text)].every((number) => knownNumbers.has(number)) &&
    [...nameWordsIn(text, names)].every((name) => knownNames.has(name))
  );
}
