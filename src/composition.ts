import type { API } from 'storybook/manager-api';
import { isCollectionEntry, isCollectionStoryId } from './collection-entry';
import { ADDON_ID } from './constants';

export const REQUEST_REF = ADDON_ID + '/request-ref';
export const RESOLVED_REF = ADDON_ID + '/resolved-ref';
export const REFS_CHANGED = ADDON_ID + '/refs-changed';

export interface RefStory {
  refId: string;
  storyId: string;
}

export interface ResolvedRef extends RefStory {
  pending?: boolean;
  story?: { title: string; name: string; previewHref: string; managerHref: string };
}

/** Resolve against the host's current composition. Never trust a URL from a file or drag. */
export function resolveRef(
  api: Pick<API, 'getRefs' | 'getData' | 'getStoryHrefs'>,
  { storyId, refId }: RefStory,
): ResolvedRef {
  const target = { storyId, refId };
  const refs = api.getRefs();
  if (!refId || !Object.hasOwn(refs, refId) || isCollectionStoryId(storyId)) return target;
  const ref = refs[refId];
  if (ref && !ref.index && !ref.indexError) return { ...target, pending: true };
  const entry = api.getData(storyId, refId);
  if (entry?.type !== 'story' || isCollectionEntry(entry)) return target;
  const hrefs = api.getStoryHrefs(storyId, {
    refId,
    base: 'origin',
    inheritArgs: false,
    inheritGlobals: false,
    embed: true,
  });
  return { ...target, story: { title: entry.title, name: entry.name, ...hrefs } };
}

// Storybook can lose a ref index while rebuilding sidebar filters during startup.
// Give initial discovery time to finish, then recheck unresolved public refs
// sequentially. Never retry a failed/authenticated ref or replace a loaded one.
export function recoverPendingRefs(api: Pick<API, 'getRefs' | 'checkRef'>) {
  let disposed = false;
  const timer = setTimeout(async () => {
    for (const id of Object.keys(api.getRefs())) {
      if (disposed) return;
      const ref = api.getRefs()[id];
      if (ref?.type !== 'server-checked' || ref.index || ref.indexError) continue;
      try {
        await api.checkRef(ref);
      } catch {
        // Keep other projects usable if this ref is unavailable.
      }
    }
  }, 1500);
  return () => {
    disposed = true;
    clearTimeout(timer);
  };
}
