import type { Delivery } from '../src/cricket/types.js';

/** Scores an innings straight from its deliveries, sharing no code with the scoring module. */
export function recount(deliveries: Delivery[]) {
  const sum = (list: Delivery[], value: (d: Delivery) => number) => list.reduce((total, d) => total + value(d), 0);
  const extraRuns = (d: Delivery, ...kinds: string[]) => (d.extra && kinds.includes(d.extra.kind) ? d.extra.runs : 0);
  const legal = (d: Delivery) => !['wide', 'noBall'].includes(d.extra?.kind ?? '');
  const names = (pickName: (d: Delivery) => string) => [...new Set(deliveries.map(pickName))];

  return {
    runs: sum(deliveries, (d) => d.batRuns + (d.extra?.runs ?? 0)),
    wickets: deliveries.filter((d) => d.wicket).length,
    balls: deliveries.filter(legal).length,
    batting: Object.fromEntries(
      names((d) => d.striker).map((name) => {
        const faced = deliveries.filter((d) => d.striker === name);
        return [name, { runs: sum(faced, (d) => d.batRuns), balls: faced.filter((d) => d.extra?.kind !== 'wide').length }];
      }),
    ),
    bowling: Object.fromEntries(
      names((d) => d.bowler).map((name) => {
        const bowled = deliveries.filter((d) => d.bowler === name);
        const conceded = (d: Delivery) => d.batRuns + extraRuns(d, 'wide', 'noBall');
        const overs = [...new Set(bowled.map((d) => d.over))].map((over) => bowled.filter((d) => d.over === over));
        return [
          name,
          {
            runs: sum(bowled, conceded),
            balls: bowled.filter(legal).length,
            wickets: bowled.filter((d) => d.wicket && d.wicket.kind !== 'runOut').length,
            maidens: overs.filter((o) => o.filter(legal).length === 6 && sum(o, conceded) === 0).length,
          },
        ];
      }),
    ),
  };
}
