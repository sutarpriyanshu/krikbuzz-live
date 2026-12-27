import { expect, it } from 'vitest';
import { agoOf } from '../src/news/ago';

it.each([
  [-5, 'just now'],
  [0.5, 'just now'],
  [1, '1 minute ago'],
  [59, '59 minutes ago'],
  [60, '1 hour ago'],
  [23 * 60 + 59, '23 hours ago'],
  [49 * 60, '2 days ago'],
])('says how long ago %s minutes are', (minutes, text) => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  expect(agoOf(new Date(now - minutes * 60_000).toISOString(), now)).toBe(text);
});
