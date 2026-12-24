import { currentInnings, formatOvers } from '@cricket/scoring';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { kitOf } from '../app/teams';
import { useTheme } from '../app/theme';
import { shortName, toneOf } from '../feed/describe';
import type { Ball, LiveData } from '../feed/types';
import { nextStep } from './reveal';
import { COLOURS } from './scene/palette';
import { Stadium, type CameraName, type Tag } from './scene/Stadium';
import { CrowdSound } from './sound';

/** How long a ball may take, so that it is over when the next one comes. */
const DEMO_SECONDS = 2.4;
const LEAGUE_SECONDS = 3.3;

export interface StageProps {
  /** The match as the server has it. */
  live: LiveData;
  /** Called with the match as it is after each ball that has been seen, or null if there is no 3D here. */
  onShow: (data: LiveData | null) => void;
  /** A boundary or wicket, with how far a six went. */
  onMoment: (ball: Ball, metres: number | null) => void;
  camera: CameraName;
  onDrag: () => void;
  hasShots: boolean;
  hasSound: boolean;
  /** A ball to show again. */
  replay: Ball | null;
  onReplayEnd: () => void;
}

/** The 3D stadium as a part of the page. Loaded only here, because it is as large as the rest of the app. */
export default function Stage({ live, onShow, onMoment, camera, onDrag, hasShots, hasSound, replay, onReplayEnd }: StageProps) {
  const box = useRef<HTMLDivElement>(null);
  const isDay = useTheme() === 'light';
  const [stadium, setStadium] = useState<Stadium | null>(null);
  const shown = useRef<LiveData | null>(null);
  /** The match after the ball that is in the air now. */
  const coming = useRef<LiveData | null>(null);
  const sound = useRef<CrowdSound | null>(null);
  const dragged = useEffectEvent(onDrag);

  useEffect(() => {
    let isGone = false;
    let made: Stadium | null = null;
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 size-full touch-none cursor-grab active:cursor-grabbing';
    const resizer = new ResizeObserver(([entry]) => made?.resize(entry!.contentRect.width, entry!.contentRect.height));
    const open = async () => {
      // The boards are painted once, so their letters have to be there.
      await document.fonts.load("800 60px 'Bricolage Grotesque Variable'").catch(() => {});
      if (isGone) return;
      try {
        made = new Stadium(canvas, {
          isLight: matchMedia('(pointer: coarse)').matches || navigator.hardwareConcurrency <= 4,
          isCalm: matchMedia('(prefers-reduced-motion: reduce)').matches,
          isDay,
        });
      } catch {
        return onShow(null);
      }
      box.current!.prepend(canvas);
      made.onDrag = () => dragged();
      made.onSound = (name) => sound.current?.play(name);
      made.onTags = (tags) => placeTags(box.current!, tags);
      resizer.observe(box.current!);
      made.resize(box.current!.clientWidth, box.current!.clientHeight);
      made.start();
      setStadium(made);
    };
    void open();
    return () => {
      isGone = true;
      resizer.disconnect();
      made?.dispose();
      canvas.remove();
      setStadium(null);
      shown.current = coming.current = null;
    };
    // Everything in it is painted for one light, so the other light needs a new one.
  }, [isDay]);

  useEffect(() => stadium?.setCamera(camera), [stadium, camera]);

  useEffect(() => {
    if (!stadium) return;
    const show = (data: LiveData) => {
      shown.current = data;
      coming.current = null;
      setScreen(stadium, data);
      onShow(data);
    };
    // Commentary arrives after its ball, and changes nothing in the stadium.
    if (coming.current?.lastSeq === live.lastSeq) {
      coming.current = live;
      return;
    }
    if (shown.current?.lastSeq === live.lastSeq) {
      shown.current = live;
      return onShow(live);
    }
    stadium.hurry();
    const canPlay = !replay && document.visibilityState === 'visible';
    if (nextStep(shown.current, live, canPlay) === 'show') {
      if (!replay) stadium.stop();
      const { battingTeam, bowlingTeam } = currentInnings(live.state);
      setTeams(stadium, battingTeam, bowlingTeam);
      return show(live);
    }
    const ball = live.balls.at(-1)!;
    coming.current = live;
    // The last ball of an innings leaves the other side batting, so ask the ball itself.
    const { battingTeam, bowlingTeam } = live.state.innings[ball.innings - 1]!;
    setTeams(stadium, battingTeam, bowlingTeam);
    stadium.bowl(
      ball,
      () => {
        show(coming.current ?? live);
        const tone = toneOf(ball);
        if (tone === 'four' || tone === 'six' || tone === 'wicket') onMoment(ball, stadium.planOf(ball).distance);
      },
      live.isOnce ? LEAGUE_SECONDS : DEMO_SECONDS,
    );
  }, [stadium, live]);

  useEffect(() => {
    if (stadium && replay) stadium.replay(replay, onReplayEnd);
  }, [stadium, replay]);

  const { state, balls } = shown.current ?? live;
  const innings = currentInnings(state).number;
  useEffect(() => {
    stadium?.setShots(hasShots ? balls.filter((ball) => ball.innings === innings) : null);
  }, [stadium, hasShots, innings, balls.length]);

  useEffect(() => {
    if (!hasSound) return;
    sound.current = new CrowdSound();
    return () => {
      sound.current?.close();
      sound.current = null;
    };
  }, [hasSound]);

  return (
    <div ref={box} aria-hidden="true" className="absolute inset-0 overflow-hidden">
      {(['striker', 'bowler', 'fielder'] as const).map((id) => (
        <p key={id} data-tag={id} className="pointer-events-none absolute top-0 left-0 hidden rounded-full bg-surface/85 px-2.5 text-sm font-bold whitespace-nowrap">
          <span />
        </p>
      ))}
    </div>
  );
}

/** Sixty times a second, so straight to the page and not through React. */
function placeTags(box: HTMLElement, tags: Tag[]) {
  for (const element of box.querySelectorAll<HTMLElement>('[data-tag]')) {
    const tag = tags.find(({ id }) => id === element.dataset.tag);
    element.style.display = tag ? 'block' : 'none';
    if (!tag) continue;
    const name = shortName(tag.text);
    if (element.firstElementChild!.textContent !== name) element.firstElementChild!.textContent = name;
    element.style.transform = `translate(${tag.x.toFixed(1)}px, ${tag.y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}

const setTeams = (stadium: Stadium, batting: string, bowling: string) => stadium.setTeams(kitOf(batting), kitOf(bowling), batting, bowling);

function setScreen(stadium: Stadium, { state, balls }: LiveData) {
  const inn = currentInnings(state);
  const { battingTeam, runs, wickets, target } = inn;
  const ball = balls.at(-1);
  const tone = ball && toneOf(ball);
  const [title, colour] = tone === 'six' ? ['Six', COLOURS.accent] : tone === 'four' ? ['Four', COLOURS.bright] : tone === 'wicket' ? ['Out', COLOURS.coral] : [battingTeam, COLOURS.bright];
  const line = state.result ?? (target === null ? `Overs ${formatOvers(inn.balls)}` : `Need ${Math.max(0, target - runs)} from ${120 - inn.balls}`);
  stadium.setScreen({ title, score: `${runs}/${wickets}`, line }, colour);
}
