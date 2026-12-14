import { privateSession, setPrivateLibrary } from '#lib/managers/private-session.svelte.ts';
import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { featureFlagsManager } from '#lib/managers/feature-flags-manager.svelte.ts';
import { resourceManager } from '#lib/managers/resource-manager.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
import { getServerConfigQuery } from '#lib/queries/server-info.query.ts';
import { initLanguage } from '#lib/utils.ts';
import { getAuthStatus, setFetch } from '@immich/sdk';
import { memoize } from 'lodash-es';

type Fetch = typeof fetch;

async function _init(fetch: Fetch) {
  // set event.fetch on the fetch-client used by @immich/sdk
  // https://kit.svelte.dev/docs/load#making-fetch-requests
  // https://github.com/oazapfts/oazapfts/blob/main/README.md#fetch-options
  setFetch(resourceManager.withCorrelationId(fetch));
  await initLanguage();
  const serverConfig = await queryClient.query(getServerConfigQuery());
  await authManager.load();
  if (privateSession.library) {
    const status = authManager.authenticated ? await getAuthStatus().catch(() => undefined) : undefined;
    if (!status?.isElevated || !status.pinCode || !(Date.parse(status.pinExpiresAt ?? '') > Date.now())) {
      setPrivateLibrary(false);
      location.replace('/photos');
      return;
    }
    privateSession.active = true;
  }

  if (!serverConfig.maintenanceMode) {
    await Promise.all([queryClient.query(getPublicConfigQuery()), featureFlagsManager.init()]);
  }
}

export const init = memoize(_init, () => 'singlevalue');
