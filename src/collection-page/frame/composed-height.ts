import { MAX_STORY_HEIGHT, MIN_STORY_HEIGHT } from '../../collection-file';
import { stableMeasurement } from './frame-size';

/** Storybook's embed preview sends dimensions in CSS pixels, including body padding. */
export function watchComposedHeight(frame: HTMLIFrameElement, commit: (height: number) => void) {
  const origin = new URL(frame.src).origin;
  let latest: number | null = null;
  let lastChange = -Infinity;
  let consecutive = 0;
  const measurement = stableMeasurement(
    () => latest,
    (height) => {
      // A viewport-sized story plus padding can grow on every iframe resize.
      // Stop following a burst until the story settles or the user interacts later.
      const now = performance.now();
      consecutive = now - lastChange < 500 ? consecutive + 1 : 1;
      lastChange = now;
      if (consecutive <= 4) commit(height);
    },
  );
  function receive(event: MessageEvent) {
    if (event.origin !== origin || !event.source || event.source !== frame.contentWindow) return;
    let data = event.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    if (data?.context !== 'iframe.resize' || !Number.isFinite(data.height) || data.height <= 0) return;
    latest = Math.min(MAX_STORY_HEIGHT, Math.max(MIN_STORY_HEIGHT, Math.ceil(data.height)));
    measurement.sample();
  }
  const request = () => frame.contentWindow?.postMessage(JSON.stringify({ context: 'iframe.resize.request' }), origin);
  window.addEventListener('message', receive);
  frame.addEventListener('load', request);
  request();
  return () => {
    measurement.dispose();
    window.removeEventListener('message', receive);
    frame.removeEventListener('load', request);
  };
}
