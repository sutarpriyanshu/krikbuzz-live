import { crc32 } from 'node:zlib';

type Ball = [batter: string, bowler: string, nonStriker: string, runs: number, more?: { extras?: Record<string, number>; wickets?: object[]; non_boundary?: boolean }];

export const ball = ([batter, bowler, non_striker, runs, more = {}]: Ball) => {
  const extras = Object.values(more.extras ?? {}).reduce((a, b) => a + b, 0);
  return {
    batter,
    bowler,
    non_striker,
    runs: { batter: runs, extras, total: runs + extras, ...(more.non_boundary && { non_boundary: true }) },
    ...(more.extras && { extras: more.extras }),
    ...(more.wickets && { wickets: more.wickets }),
  };
};

export const squad = (prefix: string) => Array.from({ length: 11 }, (_, i) => `${prefix} Player${String.fromCharCode(65 + i)}`);

interface MatchOptions {
  date?: string;
  season?: string;
  teams?: [string, string];
  squads?: [string[], string[]];
  outcome?: object;
  innings?: object[];
  stage?: string;
  /** Replaces parts of the description of the match. */
  info?: object;
}

/** A match file as Cricsheet writes them. */
export function matchFile(options: MatchOptions = {}) {
  const teams = options.teams ?? ['Perth Scorchers', 'Hobart Hurricanes'];
  const [home, away] = options.squads ?? [squad('H'), squad('A')];
  const innings = options.innings ?? [
    { team: teams[0], overs: [{ over: 0, deliveries: [ball([home[0]!, away[10]!, home[1]!, 6]), ball([home[0]!, away[10]!, home[1]!, 4])] }] },
    { team: teams[1], overs: [{ over: 0, deliveries: [ball([away[0]!, home[10]!, away[1]!, 0, { wickets: [{ kind: 'bowled', player_out: away[0] }] }])] }] },
  ];
  return {
    meta: { data_version: '1.1.0', created: '2026-12-22', revision: 1 },
    info: {
      balls_per_over: 6,
      city: 'Perth',
      dates: [options.date ?? '2026-12-20'],
      event: { name: 'Big Bash League', ...(options.stage ? { stage: options.stage } : { match_number: 7 }) },
      gender: 'male',
      match_type: 'T20',
      outcome: options.outcome ?? { winner: teams[0], by: { runs: 10 } },
      overs: 20,
      player_of_match: [home[0]],
      players: { [teams[0]]: home, [teams[1]]: away },
      registry: { people: Object.fromEntries([...home, ...away].map((name) => [name, `id-${name.replace(/\W/g, '-')}`])) },
      season: options.season ?? '2026/27',
      teams,
      toss: { decision: 'bat', winner: teams[0] },
      venue: 'Perth Stadium',
      ...options.info,
    },
    innings,
  };
}

/** Packs files into a zip without compressing them. */
export function zip(files: Record<string, unknown>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(typeof content === 'string' ? content : JSON.stringify(content));
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(data.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(name.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    parts.push(Buffer.from('PK\x03\x04'), shared, Buffer.from(name), data);
    directory.push(Buffer.from('PK\x01\x02\x14\x00'), shared, place, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const list = Buffer.concat(directory);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(Object.keys(files).length, 4);
  end.writeUInt16LE(Object.keys(files).length, 6);
  end.writeUInt32LE(list.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, list, Buffer.from('PK\x05\x06'), end]);
}
