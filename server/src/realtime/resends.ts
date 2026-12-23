import { readFile } from 'node:fs/promises';

/**
 * How many packets this machine has had to send again since it started. If it grows while fans see
 * slow balls, the network next to the server is losing packets. Null where Linux doesn't say.
 */
export async function packetResends(): Promise<number | null> {
  const lines = await readFile('/proc/net/snmp', 'utf8').then((text) => text.split('\n'), () => []);
  const [names, values] = lines.filter((line) => line.startsWith('Tcp:')).map((line) => line.split(' '));
  const count = Number(values?.[names?.indexOf('RetransSegs') ?? -1]);
  return Number.isFinite(count) ? count : null;
}
