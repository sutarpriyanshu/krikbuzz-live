import { and, desc, eq, gt, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { chatLimits, chatMessages, matches, users } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { matchNotFound } from '../match/service.js';
import type { Moderator } from './moderation.js';
import { breaksRules } from './rules.js';

export const MAX_MESSAGE_LENGTH = 300;
const LIMIT = 5;
const WINDOW_SECONDS = 10;
const PAGE = 50;

export interface ChatMessage {
  type: 'chat';
  matchId: string;
  /** Increases with every message, so clients can sort by it and drop repeats. */
  id: number;
  userId: string;
  name: string;
  text: string;
  sentAt: string;
}

/** Sent when a second look finds that a message should not have been shown. */
export interface ChatRemovedMessage {
  type: 'chat_removed';
  matchId: string;
  id: number;
}

export class ChatService {
  constructor(
    private db: Db,
    private moderator: Moderator,
    private publish: (event: ChatMessage | ChatRemovedMessage) => void,
  ) {}

  async send(matchId: string, author: { id: string; name: string }, text: string): Promise<ChatMessage> {
    await this.requireMatch(matchId);
    if (breaksRules(text)) throw messageBlocked();
    // Counted before the AI is asked, so a slow answer can't stretch the window.
    await this.countAgainstLimit(author.id);

    const { allowed, checkedBy } = await this.moderator.check(text);
    if (!allowed) throw messageBlocked();
    const [row] = await this.db
      .insert(chatMessages)
      .values({ matchId, userId: author.id, text, checkedBy })
      .returning({ id: chatMessages.id, sentAt: chatMessages.sentAt });
    const message = toMessage({ matchId, userId: author.id, name: author.name, text, ...row! });
    this.publish(message);
    if (checkedBy === 'rules') void this.recheck(message).catch(() => {});
    return message;
  }

  /**
   * Runs when the server starts. Applies the current rules to the last day's messages, which may be
   * older than the rules, and picks up second looks that a restart cut short.
   */
  async recheckRecent() {
    const { matchId, id, text, checkedBy } = chatMessages;
    const recent = await this.db
      .select({ matchId, id, text, checkedBy })
      .from(chatMessages)
      .where(gt(chatMessages.sentAt, sql`now() - interval '1 day'`))
      .orderBy(desc(id));
    for (const message of recent) if (breaksRules(message.text)) await this.remove(message);
    const pending = recent.filter((message) => message.checkedBy === 'rules' && !breaksRules(message.text));
    for (const message of pending.slice(0, PAGE)) await this.recheck(message);
  }

  private async recheck({ matchId, id, text }: Pick<ChatMessage, 'matchId' | 'id' | 'text'>) {
    const { allowed, checkedBy } = await this.moderator.recheck(text);
    if (checkedBy === 'rules') return;
    if (allowed) {
      await this.db.update(chatMessages).set({ checkedBy }).where(eq(chatMessages.id, id));
      return;
    }
    await this.remove({ matchId, id });
  }

  private async remove({ matchId, id }: Pick<ChatMessage, 'matchId' | 'id'>) {
    await this.db.delete(chatMessages).where(eq(chatMessages.id, id));
    this.publish({ type: 'chat_removed', matchId, id });
  }

  /** The latest messages, oldest first, or the ones before a given id. */
  async history(matchId: string, before?: number): Promise<ChatMessage[]> {
    await this.requireMatch(matchId);
    const { id, userId, text, sentAt } = chatMessages;
    const rows = await this.db
      .select({ matchId: chatMessages.matchId, id, userId, name: users.name, text, sentAt })
      .from(chatMessages)
      .innerJoin(users, eq(users.id, userId))
      .where(and(eq(chatMessages.matchId, matchId), before === undefined ? undefined : lt(id, before)))
      .orderBy(desc(id))
      .limit(PAGE);
    return rows.reverse().map(toMessage);
  }

  /**
   * Keeps the times of each fan's recent messages in one row. Postgres locks that row for the update,
   * so the limit holds for parallel requests, even to different servers.
   */
  private async countAgainstLimit(userId: string) {
    const recent = sql`array(select t from unnest(${chatLimits.sentAt}) t where t > now() - make_interval(secs => ${WINDOW_SECONDS}))`;
    const counted = await this.db
      .insert(chatLimits)
      .values({ userId, sentAt: sql`array[now()]` })
      .onConflictDoUpdate({
        target: chatLimits.userId,
        set: { sentAt: sql`${recent} || now()` },
        setWhere: sql`cardinality(${recent}) < ${LIMIT}`,
      })
      .returning({ userId: chatLimits.userId });
    if (counted.length === 0) {
      throw new ApiError(429, 'too_many_messages', `You can send ${LIMIT} messages every ${WINDOW_SECONDS} seconds. Wait a moment.`);
    }
  }

  private async requireMatch(matchId: string) {
    const [match] = await this.db.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId));
    if (!match) throw matchNotFound();
  }
}

const messageBlocked = () =>
  new ApiError(422, 'message_blocked', "This message looks abusive, so it wasn't sent. Change it and try again.");

const toMessage = ({ sentAt, ...row }: Omit<ChatMessage, 'type' | 'sentAt'> & { sentAt: Date }): ChatMessage => ({
  type: 'chat',
  ...row,
  sentAt: sentAt.toISOString(),
});
