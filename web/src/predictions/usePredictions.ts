import type { Bucket, OverRef } from '@cricket/predictions';
import { useCallback, useEffect, useState } from 'react';
import { request, RequestError } from '../api';
import type { Account } from '../components/Account';
import { isSameOver, type Prediction } from './summary';

/** The logged-in fan's predictions for this match, and a way to add one. */
export function usePredictions(matchId: string, loop: number, { user, logOut, askToLogIn }: Account) {
  const [all, setAll] = useState<Prediction[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState<Bucket | null>(null);
  const path = `/api/matches/${matchId}/predictions`;
  const userId = user?.id;

  const refresh = useCallback(async () => {
    const { predictions } = await request<{ predictions: Prediction[] }>(path);
    setAll(predictions);
  }, [path]);

  useEffect(() => {
    setAll([]);
    setError('');
    if (userId) refresh().catch(() => {});
  }, [userId, refresh]);

  async function predict(over: OverRef, bucket: Bucket) {
    if (!user) return askToLogIn();
    setSending(bucket);
    setError('');
    try {
      const { prediction } = await request<{ prediction: Prediction }>(path, { ...over, bucket, loop });
      setAll((known) => [...known, prediction]);
    } catch (err) {
      const { status, code, message } = err as RequestError;
      if (status === 401) logOut();
      // Made on another device, so show that one.
      if (code === 'already_predicted') await refresh().catch(() => {});
      else setError(message);
    } finally {
      setSending(null);
    }
  }

  const predictions = all.filter((p) => p.loop === loop);
  const find = (over: OverRef) => predictions.find((p) => isSameOver(p, over));
  return { predictions, find, predict, sending, error };
}
