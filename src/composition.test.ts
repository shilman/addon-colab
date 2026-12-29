import type { API } from 'storybook/manager-api';
import { afterEach, expect, it, vi } from 'vitest';
import { recoverPendingRefs, resolveRef } from './composition';

const target = { refId: 'ocean', storyId: 'counter--primary' };
const hrefs = {
  managerHref: '/?path=/story/ocean_counter--primary',
  previewHref: 'https://ocean.example/iframe.html?id=counter--primary',
};
function setup() {
  const ref: ReturnType<API['getRefs']>[string] = {
    id: 'ocean',
    url: 'https://ocean.example',
    type: 'server-checked',
    index: {},
    previewInitialized: false,
  };
  const refs: ReturnType<API['getRefs']> = { ocean: ref };
  const api = {
    getRefs: () => refs,
    getData: vi.fn<() => { type: string; title?: string; name?: string; tags?: string[] } | undefined>(() => ({
      type: 'story',
      title: 'Counter',
      name: 'Primary',
    })),
    getStoryHrefs: vi.fn(() => hrefs),
    checkRef: vi.fn(async () => {}),
  };
  return {
    refs,
    ref,
    api: api as unknown as Parameters<typeof resolveRef>[0] & Parameters<typeof recoverPendingRefs>[0],
    spies: api,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

it('uses the ref for lookup and both URLs without inheriting host args or globals', () => {
  const { api, spies } = setup();
  expect(resolveRef(api, target)).toEqual({ ...target, story: { title: 'Counter', name: 'Primary', ...hrefs } });
  expect(spies.getData).toHaveBeenCalledWith(target.storyId, target.refId);
  expect(spies.getStoryHrefs).toHaveBeenCalledWith(target.storyId, {
    refId: 'ocean',
    base: 'origin',
    inheritArgs: false,
    inheritGlobals: false,
    embed: true,
  });
});
it.each(['', 'missing', 'constructor', '__proto__'])('never falls back to a local story for ref "%s"', (refId) => {
  const { api, spies } = setup();
  expect(resolveRef(api, { ...target, refId }).story).toBeUndefined();
  expect(spies.getData).not.toHaveBeenCalled();
});
it('distinguishes pending indexes from missing stories, docs and collections', () => {
  const { api, spies, ref } = setup();
  delete ref.index;
  expect(resolveRef(api, target).pending).toBe(true);
  ref.index = {};
  for (const entry of [undefined, { type: 'docs' }, { type: 'story', tags: ['colab-collection'] }]) {
    spies.getData.mockReturnValueOnce(entry);
    expect(resolveRef(api, target)).toEqual(target);
  }
  expect(spies.getStoryHrefs).not.toHaveBeenCalled();
});
it('rechecks only still-pending public refs once and can cancel before startup finishes', async () => {
  vi.useFakeTimers();
  const { api, refs, ref, spies } = setup();
  const pending = { ...ref, id: 'forest' };
  delete pending.index;
  Object.assign(refs, {
    forest: pending,
    private: { ...pending, type: 'unknown' },
    failed: { ...pending, indexError: new Error() },
    slow: { ...pending },
  });
  recoverPendingRefs(api)();
  recoverPendingRefs(api);
  refs.slow!.index = {};
  await vi.runAllTimersAsync();
  expect(spies.checkRef).toHaveBeenCalledExactlyOnceWith(pending);
});
