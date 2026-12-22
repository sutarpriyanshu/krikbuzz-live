import { eq, sql } from 'drizzle-orm';
import { isGrounded, namesIn } from '../ai/grounding.js';
import { outcomeOf } from '../cricket/describe.js';
import { ALL_NAMES } from '../cricket/teams.js';
import type { Delivery } from '../cricket/types.js';
import type { Db } from '../db/client.js';
import { commentaryLines } from '../db/schema.js';

/** These make sense only after the ball before, so the line can't be used elsewhere. */
const TIED_TO_CONTEXT = /\b(again|another|back-to-back|still|consecutive|successive|straight|once more|this time|finally|also|too|repeat\w*|follow\w*|continue\w*)\b/i;

/** Balls with the same kind can share a line, because everything it may mention is the same. */
function kindOf(d: Delivery): string | null {
  if (!d.detail || d.wicket || d.freeHit) return null;
  const { length, shot, area } = d.detail;
  return [outcomeOf(d), length, shot, area].join('|');
}

const surname = (name: string) => name.split(' ').at(-1)!;

/**
 * Lines the AI wrote for earlier balls, with the names taken out. When no model can be reached, a ball
 * of the same kind gets one of them with its own players' names.
 */
export class CommentaryLibrary {
  constructor(private db: Db) {}

  async keep(d: Delivery, line: string) {
    const kind = kindOf(d);
    if (!kind || TIED_TO_CONTEXT.test(line)) return;
    const template = line
      .replaceAll(d.bowler, '{bowler}')
      .replaceAll(d.striker, '{batter}')
      .replaceAll(new RegExp(`\\b${surname(d.bowler)}\\b`, 'g'), '{bowler}')
      .replaceAll(new RegExp(`\\b${surname(d.striker)}\\b`, 'g'), '{batter}');
    if (!template.includes('{') || namesIn(template, ALL_NAMES).size > 0) return;
    await this.db.insert(commentaryLines).values({ kind, template }).onConflictDoNothing();
  }

  async find(d: Delivery): Promise<string | null> {
    const kind = kindOf(d);
    if (!kind) return null;
    const [row] = await this.db
      .select()
      .from(commentaryLines)
      .where(eq(commentaryLines.kind, kind))
      .orderBy(sql`random()`)
      .limit(1);
    if (!row) return null;
    const line = row.template.replaceAll('{bowler}', surname(d.bowler)).replaceAll('{batter}', surname(d.striker));
    return isGrounded(line, `${kind} ${d.bowler} ${d.striker}`, ALL_NAMES) ? line : null;
  }
}
