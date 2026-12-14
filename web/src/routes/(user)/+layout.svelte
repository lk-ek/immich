<script lang="ts">
  import { privateSession } from '#lib/managers/private-session.svelte.ts';
  import { eventManager } from '#lib/managers/event-manager.svelte.ts';
  import { queryClient } from '#lib/queries/client.ts';
  import { QueryKeys } from '#lib/queries/query-keys.ts';
  import { getAuthStatus } from '@immich/sdk';
  import { onMount } from 'svelte';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import DragAndDropUploadOverlay from './DragAndDropUploadOverlay.svelte';

  onMount(() => {
    let timer: ReturnType<typeof setTimeout>;
    let sequence = 0;
    const channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('immich-private');
    const revoke = () => {
      sequence++;
      clearTimeout(timer);
      privateSession.active = false;
      assetViewerManager.showAssetViewer(false);
      queryClient.removeQueries({ queryKey: QueryKeys.memories() });
      queryClient.removeQueries({ queryKey: QueryKeys.people(), predicate: (q) => q.queryKey.at(-1) === 'private' });
      if (/^\/(memories|people)\//.test(page.url.pathname)) location.replace('/photos');
    };
    const check = async () => {
      const current = ++sequence;
      const wasActive = privateSession.active;
      try {
        const status = await getAuthStatus();
        if (sequence !== current) return;
        const remaining = Date.parse(status.pinExpiresAt ?? '') - Date.now();
        if (status.isElevated && remaining > 0) {
          clearTimeout(timer);
          timer = setTimeout(() => { void check(); privateSession.active = false; }, remaining);
          privateSession.active = true;
        } else if (wasActive) {
          eventManager.emit('SessionLocked');
        }
      } catch {
        if (current === sequence && wasActive) eventManager.emit('SessionLocked');
      }
    };
    if (channel) channel.onmessage = () => {
      if (privateSession.active) eventManager.emit('SessionLocked');
    };
    const off = eventManager.on({
      SessionLocked: () => {
        if (privateSession.active) channel?.postMessage('lock');
        revoke();
      },
      AuthLogout: () => { sequence++; clearTimeout(timer); privateSession.active = false; },
    });
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    void check();
    return () => {
      sequence++;
      clearTimeout(timer);
      privateSession.active = false;
      channel?.close();
      off();
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
    };
  });

  interface Props {
    children?: Snippet;
  }

  let { children }: Props = $props();

  // $page.data.asset is loaded by route specific +page.ts loaders if that
  // route contains the assetId path.
  $effect.pre(() => {
    if (page.data.asset) {
      assetViewerManager.setAsset(page.data.asset);
    } else {
      assetViewerManager.showAssetViewer(false);
    }
    const asset = page.url.searchParams.get('at');
    assetViewerManager.gridScrollTarget = { at: asset };
  });
</script>

<div class:display-none={assetViewerManager.isViewing}>
  {@render children?.()}
</div>
<DragAndDropUploadOverlay />

<style>
  :root {
    overscroll-behavior: none;
  }
  .display-none {
    display: none;
  }
</style>
