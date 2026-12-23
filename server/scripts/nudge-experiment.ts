/** Temporary: compares fans that get a nudge after each ball with fans that don't, on the same balls. */
const [url = '', count = '200', seconds = '90'] = process.argv.slice(2);
const arrivals = new Map<number, Map<number, number>>();
const sockets = Array.from({ length: Number(count) }, (_, i) => {
  const socket = new WebSocket(`${url.replace(/^http/, 'ws')}/ws?matchId=demo${i % 2 ? '&nudge=1' : ''}`);
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data as string);
    if (message.type !== 'ball') return;
    if (!arrivals.has(message.seq)) arrivals.set(message.seq, new Map());
    arrivals.get(message.seq)!.set(i, Date.now());
  };
  return socket;
});
setTimeout(() => {
  const seqs = [...arrivals.keys()].sort((a, b) => a - b).slice(2, -1);
  for (const half of [0, 1]) {
    const lags = seqs.flatMap((seq) => {
      const times = arrivals.get(seq)!;
      const first = Math.min(...times.values());
      return [...times].filter(([i]) => i % 2 === half).map(([, at]) => at - first);
    });
    const over = (ms: number) => lags.filter((lag) => lag > ms).length;
    console.log(`${half ? 'NUDGED' : 'PLAIN '} deliveries ${lags.length} over150 ${over(150)} over300 ${over(300)} over500 ${over(500)} max ${Math.max(...lags)} slow ${lags.filter((l) => l > 150).sort((a, b) => a - b).join(',')}`);
  }
  for (const socket of sockets) socket.close();
  process.exit(0);
}, Number(seconds) * 1000);
