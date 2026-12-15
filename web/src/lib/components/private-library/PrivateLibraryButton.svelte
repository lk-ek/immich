<script lang="ts">
  import { page } from '$app/state';
  import { Route } from '#lib/route.ts';
  import { Icon } from '@immich/ui';
  import { t } from 'svelte-i18n';
  import { privateSession, setPrivateLibrary } from '#lib/managers/private-session.svelte.ts';
  import { getAuthStatus, lockAuthSession } from '@immich/sdk';
  import { mdiLockOpenVariantOutline, mdiLockOutline } from '@mdi/js';
  import { goto } from '$app/navigation';
  import { eventManager } from '#lib/managers/event-manager.svelte.ts';

  let switching = $state(false);
  async function toggleLibrary() {
    if (switching) return;
    switching = true;
    try {
      if (privateSession.library) {
        document.documentElement.style.visibility = 'hidden';
        try {
          await lockAuthSession({ signal: AbortSignal.timeout(5000) });
        } finally {
          eventManager.emit('SessionLocked');
        }
        return;
      }
      const status = await getAuthStatus();
      if (status.isElevated && status.pinCode) {
        setPrivateLibrary(true);
        location.reload();
      } else {
        const target = Route.pinPrompt({ continue: page.url.pathname + page.url.search });
        await goto(target + '&privateLibrary=1');
      }
    } finally {
      switching = false;
    }
  }
</script>

<button
  type="button"
  class="rounded-full p-2"
  class:bg-amber-500={privateSession.library}
  class:text-black={privateSession.library}
  aria-pressed={privateSession.library}
  aria-label={$t('private_library_mode')}
  title={privateSession.library ? $t('lock') : $t('private_library_mode')}
  onclick={toggleLibrary}
  disabled={switching}
>
  <Icon icon={privateSession.library ? mdiLockOpenVariantOutline : mdiLockOutline} size="24" />
</button>
