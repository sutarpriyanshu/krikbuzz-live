import { STATUS_CODES, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import type { Hub } from './hub.js';

const query = z.object({
  matchId: z.string().min(1).max(64),
  since: z.coerce.number().int().min(0).optional(),
  nudge: z.literal('1').optional(),
});

const HEARTBEAT_MS = 25_000;
/** Protects the 512 MB host. Railway has reported trouble near 6,000 connections per copy. */
const MAX_CLIENTS = 5000;
const SERVICE_RESTART = 1012;

/** Serves /ws?matchId=<id>&since=<seq> on the API's own HTTP server. */
export function serveSockets(server: Server, hub: Hub, onError: (error: unknown) => void) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  const alive = new WeakSet<WebSocket>();

  async function onUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on('error', () => socket.destroy());
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname !== '/ws') return refuse(socket, 404);
      const parsed = query.safeParse(Object.fromEntries(url.searchParams));
      if (!parsed.success) return refuse(socket, 400);
      if (wss.clients.size >= MAX_CLIENTS) return refuse(socket, 503);
      const { matchId, since, nudge } = parsed.data;
      const room = await hub.open(matchId);
      if (socket.destroyed) return;

      wss.handleUpgrade(request, socket, head, (client) => {
        alive.add(client);
        client.on('pong', () => alive.add(client));
        client.on('error', () => client.terminate());
        client.on('close', () => hub.leave(matchId, client));
        room.join(client, since, nudge === '1');
      });
    } catch (error) {
      if (error instanceof ApiError) return refuse(socket, error.statusCode);
      onError(error);
      refuse(socket, 500);
    }
  }
  server.on('upgrade', onUpgrade);

  // Phones often vanish without closing. A client that missed a whole heartbeat is dropped.
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!alive.has(client)) {
        client.terminate();
        continue;
      }
      alive.delete(client);
      client.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    close() {
      clearInterval(heartbeat);
      server.off('upgrade', onUpgrade);
      for (const client of wss.clients) client.close(SERVICE_RESTART, 'Server restarting');
    },
  };
}

function refuse(socket: Duplex, status: number) {
  socket.end(`HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
