import { afterEach, expect, it, vi } from 'vitest';
import { watchComposedHeight } from './composed-height';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  vi.useFakeTimers();
  const parent = new EventTarget();
  vi.stubGlobal('window', parent);
  const origin = 'https://remote.example';
  const contentWindow = { postMessage: vi.fn() };
  const frame = Object.assign(new EventTarget(), {
    clientHeight: 120,
    src: origin + '/iframe.html?id=example--one',
    contentWindow,
  });
  const commit = vi.fn();
  const stop = watchComposedHeight(frame as unknown as HTMLIFrameElement, commit);
  const send = (data: unknown, overrides: object = {}) =>
    parent.dispatchEvent(Object.assign(new Event('message'), { origin, source: contentWindow, data, ...overrides }));
  return { send, commit, stop, frame };
}

it('only accepts dimensions from the expected origin and iframe', () => {
  const { send, commit, frame, stop } = setup();
  expect(frame.contentWindow.postMessage).toHaveBeenCalledWith(
    JSON.stringify({ context: 'iframe.resize.request' }),
    'https://remote.example',
  );
  const data = { context: 'iframe.resize', height: 201 };
  send(data, { origin: 'https://other.example' });
  send(data, { source: {} });
  send('not json');
  send({ ...data, context: 'unrelated' });
  for (const height of [0, -1, NaN, Infinity, '123']) send({ ...data, height });
  vi.advanceTimersByTime(300);
  expect(commit).not.toHaveBeenCalled();
  send(JSON.stringify(data));
  send({ ...data, height: 120.5 });
  vi.advanceTimersByTime(150);
  expect(commit).toHaveBeenCalledExactlyOnceWith(121);
  send(data);
  stop();
  send(data);
  frame.dispatchEvent(new Event('load'));
  vi.advanceTimersByTime(500);
  expect(commit).toHaveBeenCalledTimes(1);
  expect(frame.contentWindow.postMessage).toHaveBeenCalledTimes(1);
});

it('bounds viewport feedback and accepts new content after it settles', () => {
  const { send, commit, stop, frame } = setup();
  commit.mockImplementation((height) => {
    frame.clientHeight = height;
  });
  for (let i = 0; i < 5; i++) {
    send({ context: 'iframe.resize', height: 160 + i * 32 });
    vi.advanceTimersByTime(180);
  }
  expect(commit).toHaveBeenCalledTimes(4);
  vi.advanceTimersByTime(800);
  send({ context: 'iframe.resize', height: 80 });
  vi.advanceTimersByTime(150);
  expect(commit).toHaveBeenLastCalledWith(80);
  stop();
});

it('follows rapid interaction even when the final height repeats a previous one', () => {
  const { send, commit, stop, frame } = setup();
  for (const height of [269, 149, 269, 149, 269]) {
    send({ context: 'iframe.resize', height });
    vi.advanceTimersByTime(150);
    frame.clientHeight = height;
    send({ context: 'iframe.resize', height });
    vi.advanceTimersByTime(150);
  }
  expect(commit.mock.calls.flat()).toEqual([269, 149, 269, 149, 269]);
  stop();
});
