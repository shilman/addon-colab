import { MAX_STORY_HEIGHT, MIN_STORY_HEIGHT } from '../../collection-file';
import { stableMeasurement } from './frame-size';

/** Storybook's embed preview sends dimensions in CSS pixels, including body padding. */
export function watchComposedHeight(frame: HTMLIFrameElement, commit: (height: number) => void) {
  const origin = new URL(frame.src).origin;
  let latest: number | null = null;
  let applied: number | undefined;
  let previousViewport: number | undefined;
  let feedback = 0;
  const measurement = stableMeasurement(
    () => latest,
    (height) => {
      applied = height;
      commit(height);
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
    // Only a change in the iframe viewport to our last applied height can
    // be resize feedback. A click can change content at any frequency.
    const viewport = frame.clientHeight;
    const echo = viewport === applied && viewport !== previousViewport;
    previousViewport = viewport;
    const next = Math.min(MAX_STORY_HEIGHT, Math.max(MIN_STORY_HEIGHT, Math.ceil(data.height)));
    feedback = echo && next !== applied ? feedback + 1 : 0;
    // A 100vh story plus padding can keep growing on every resize.
    // Ignore the feedback, leaving the next independent change eligible.
    if (feedback >= 4) return;
    latest = next;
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
