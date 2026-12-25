/** Temporary: what CricketData lists today, to see which small matches it covers. */
export function probe(key: string | undefined) {
  const found: { isOn: boolean; pages: unknown[] } = { isOn: Boolean(key), pages: [] };
  const look = async () => {
    for (const path of ['currentMatches?offset=0', 'card']) {
      try {
        const third = (found.pages[0] as any)?.ids?.find((m: any) => /3rd T20I, Uzbek/.test(m[1]));
        const url = path === 'card' ? `match_scorecard?id=${third?.[0]}` : path;
        const response = await fetch(`https://api.cricapi.com/v1/${url}&apikey=${encodeURIComponent(key!)}`, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
        const body = (await response.json()) as any;
        found.pages.push({ path, http: response.status, status: body.status, reason: String(body.reason ?? '').replaceAll(key!, '…'), info: body.info, ids: body.data?.map?.((m: any) => [m.id, m.name]), card: path === 'card' ? body.data : null, list: body.data?.map?.((m: any) => [m.dateTimeGMT, m.name, m.matchType, m.status, m.matchStarted, m.matchEnded, m.score?.length].join(' | ')) });
      } catch (error) {
        found.pages.push({ path, error: (error as Error).name });
      }
    }
  };
  if (key) void look();
  return found;
}
