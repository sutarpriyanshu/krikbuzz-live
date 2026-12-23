import type { ChatMessage } from '../src/chat/service.js';
import type { BallMessage } from '../src/match/service.js';
import type { LeaderboardMessage } from '../src/predictions/service.js';

export interface Fan {
  balls: (BallMessage & { receivedAt: number })[];
  leaderboards: LeaderboardMessage[];
  chat: ChatMessage[];
  commentary: { seq: number; text: string }[];
  synced: { firstSeq: number; lastSeq: number; replayed: number } | null;
  closed: boolean;
  /** Why the connection closed, if the server or the network closed it. */
  closeCode: number | null;
  close(): void;
}

/** Connects like a fan's phone and keeps every ball it receives. Rejects if the server refuses. */
export function connectFan(url: string, query: { matchId?: string; since?: number | string } = {}): Promise<Fan> {
  const params = new URLSearchParams({ matchId: query.matchId ?? 'demo' });
  if (query.since !== undefined) params.set('since', String(query.since));
  const socket = new WebSocket(`${url.replace(/^http/, 'ws')}/ws?${params}`);
  const fan: Fan = { balls: [], leaderboards: [], chat: [], commentary: [], synced: null, closed: false, closeCode: null, close: () => socket.close() };
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data as string);
    if (message.type === 'ball') fan.balls.push({ ...message, receivedAt: Date.now() });
    if (message.type === 'leaderboard') fan.leaderboards.push(message);
    if (message.type === 'chat') fan.chat.push(message);
    if (message.type === 'commentary') fan.commentary.push(...message.lines);
    if (message.type === 'synced') fan.synced = message;
  };
  return new Promise((resolve, reject) => {
    socket.onopen = () => resolve(fan);
    socket.onclose = ({ code }) => {
      fan.closed = true;
      fan.closeCode = code;
      reject(new Error('The server refused the connection.'));
    };
  });
}

export const isUnbroken = (seqs: number[]) => seqs.every((seq, i) => i === 0 || seq === seqs[i - 1]! + 1);
