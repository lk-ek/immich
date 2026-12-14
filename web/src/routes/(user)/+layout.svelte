<script lang="ts">
  import { privateSession, setPrivateLibrary } from '#lib/managers/private-session.svelte.ts';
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
      const library = privateSession.library;
      setPrivateLibrary(false);
      privateSession.active = false;
      if (library) {
        document.documentElement.style.visibility = 'hidden';
        void queryClient.cancelQueries();
        queryClient.removeQueries({ predicate: (q) => q.queryKey.at(-1) === 'private' });
        location.replace('/photos');
        return;
      }
      assetViewerManager.showAssetViewer(false);
      queryClient.removeQueries({ queryKey: QueryKeys.memories() });
      queryClient.removeQueries({ queryKey: QueryKeys.people(), predicate: (q) => q.queryKey.at(-1) === 'private' });
      if (/^\/(memories|people)\//.test(page.url.pathname)) location.replace('/photos');
    };
    const check = async () => {
      const current = ++sequence;
      const wasActive = privateSession.active || privateSession.library;
      try {
        const status = await getAuthStatus({ signal: AbortSignal.timeout(8000) });
        if (sequence !== current) return;
        const remaining = Date.parse(status.pinExpiresAt ?? '') - Date.now();
        if (status.isElevated && remaining > 0) {
          clearTimeout(timer);
          timer = setTimeout(() => eventManager.emit('SessionLocked'), remaining);
          if (privateSession.library && !document.hidden) document.documentElement.style.visibility = '';
          privateSession.active = true;
        } else if (wasActive) {
          eventManager.emit('SessionLocked');
        }
      } catch {
        if (current === sequence && wasActive) eventManager.emit('SessionLocked');
      }
    };
    if (channel) channel.onmessage = () => {
      if (privateSession.active || privateSession.library) revoke();
    };
    const conceal = () => {
      if (privateSession.library) document.documentElement.style.visibility = 'hidden';
    };
    const restore = async () => {
      await check();
    };
    const off = eventManager.on({
      SessionLocked: () => {
        if (privateSession.active || privateSession.library) channel?.postMessage('lock');
        revoke();
      },
      AuthLogout: () => { setPrivateLibrary(false); sequence++; clearTimeout(timer); privateSession.active = false; },
    });
    const visibility = () => {
      if (!privateSession.library) return;
      if (document.hidden) conceal();
      else void check();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', restore);
    window.addEventListener('pagehide', conceal);
    void check();
    return () => {
      sequence++;
      clearTimeout(timer);
      if (!privateSession.library) privateSession.active = false;
      channel?.close();
      off();
      document.removeEventListener('visibilitychange', visibility);
      document.documentElement.style.visibility = '';
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('pagehide', conceal);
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
