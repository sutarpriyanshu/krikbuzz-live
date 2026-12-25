import { useEffect, useRef, useState } from 'react';
import type { LiveData } from '../feed/types';
import { Commentators } from './commentators';
import { callOf } from './commentary';

/** Lets the commentators react to the big moments as they are seen. Returns the words being said. */
export function useCommentary(data: LiveData, isOn: boolean, hasVoice: boolean): string | null {
  const [line, setLine] = useState<string | null>(null);
  const team = useRef<Commentators | null>(null);
  const last = useRef(0);

  useEffect(() => {
    if (!isOn) return;
    const commentators = (team.current = new Commentators(setLine));
    commentators.open();
    last.current = data.lastSeq;
    if (!data.state.result) commentators.call({ topic: 'welcome', after: null, rank: 1 });
    const quiet = () => document.visibilityState === 'hidden' && commentators.hush();
    document.addEventListener('visibilitychange', quiet);
    return () => {
      document.removeEventListener('visibilitychange', quiet);
      commentators.close();
      team.current = null;
    };
  }, [isOn]);

  useEffect(() => {
    const commentators = team.current;
    if (!commentators) return;
    if (commentators.isHeard && !hasVoice) commentators.hush();
    commentators.isHeard = hasVoice;
  }, [isOn, hasVoice]);

  // Nobody talks about the last match while the next one is on.
  useEffect(() => () => team.current?.hush(), [data.loop]);

  useEffect(() => {
    if (!team.current || last.current === data.lastSeq) return;
    // After a gap, such as a lost connection, the newest ball is old news.
    const isNext = data.lastSeq === last.current + 1;
    last.current = data.lastSeq;
    const call = isNext && data.balls.length > 0 && document.visibilityState === 'visible' && callOf(data.balls, data);
    if (call) team.current.call(call);
  }, [data, isOn]);

  return line;
}
