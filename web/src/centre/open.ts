import type { VenueId } from '@cricket/venues';
import { Stadium } from './scene/Stadium';

/** Builds a stadium inside a box on the page. Gives back what takes it away again. */
export function openStadium(box: HTMLElement, { isDay, venue }: { isDay: boolean; venue: VenueId }, onOpen: (stadium: Stadium) => void, onFail: () => void): () => void {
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
        venue,
      });
    } catch {
      return onFail();
    }
    box.prepend(canvas);
    resizer.observe(box);
    made.resize(box.clientWidth, box.clientHeight);
    onOpen(made);
    made.start();
  };
  void open();
  return () => {
    isGone = true;
    resizer.disconnect();
    made?.dispose();
    canvas.remove();
  };
}
