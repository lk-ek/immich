import { memoryManager } from '#lib/managers/memory-manager.svelte.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import type { PageLoad } from './$types';

export const load = (async ({ url }) => {
  await authenticate(url);
  memoryManager.applyPreferences();

  const $t = await getFormatter();

  return {
    meta: {
      title: $t('explore'),
    },
  };
}) satisfies PageLoad;
