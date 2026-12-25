/** The parts of a match, in the same order with the same names on the match page and beside the 3D stadium. */
export const SECTIONS = [
  { name: 'Balls', icon: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01' },
  { name: 'Score', icon: 'M4 5h16v14H4zM4 10h16M10 10v9' },
  { name: 'Stats', icon: 'M5 20V11M12 20V4M19 20v-6' },
  { name: 'Predict', icon: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10M12 12h.01' },
  { name: 'Chat', icon: 'M4 5h16v11H11l-5 4v-4H4z' },
  { name: 'Ask', icon: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01' },
] as const;

export type SectionName = (typeof SECTIONS)[number]['name'];
