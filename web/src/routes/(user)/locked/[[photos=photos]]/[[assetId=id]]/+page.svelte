<script lang="ts">
  import { page } from '$app/state';
  import PrivateAlbums from './PrivateAlbums.svelte';
  import { mdiFolderLockOutline } from '@mdi/js';
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import OnEvents from '#lib/components/OnEvents.svelte';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import DeleteAssetsAction from '#lib/components/timeline/actions/DeleteAssetsAction.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import SelectAllAction from '#lib/components/timeline/actions/SelectAllAction.svelte';
  import SetVisibilityAction from '#lib/components/timeline/actions/SetVisibilityAction.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import { Route } from '#lib/route.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { getUserActions } from '#lib/services/user.service.ts';
  import { AssetVisibility } from '@immich/sdk';
  import { mdiDotsVertical } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  let timelineManager = $state<TimelineManager>() as TimelineManager;
  let albums = $state(false);
  const options = { visibility: AssetVisibility.Locked };

  const handleMoveOffLockedFolder = (assetIds: string[]) => {
    assetMultiSelectManager.clear();
    timelineManager.removeAssets(assetIds);
  };

  const { LockSession } = $derived(getUserActions($t));

  $effect(() => {
    if (!data.pinExpiresAt) {
      return;
    }
    const timer = setTimeout(() => void onSessionLocked(), Math.max(0, Date.parse(data.pinExpiresAt) - Date.now()));
    return () => clearTimeout(timer);
  });

  const onSessionLocked = async () => {
    albums = false;
    await goto(Route.photos());
  };
</script>

<OnEvents {onSessionLocked} />

<UserPageLayout
  title={data.meta.title}
  actions={[
    {
      title: albums ? $t('photos') : $t('albums'),
      icon: mdiFolderLockOutline,
      onAction: () => {
        albums = !albums;
      },
    },
    LockSession,
  ]}
  hideNavbar={assetMultiSelectManager.selectionActive}
  scrollbar={false}
>
  {#if albums && !page.params.assetId}
    <PrivateAlbums />
  {:else}
    <Timeline enableRouting={true} bind:timelineManager {options} assetInteraction={assetMultiSelectManager}>
      {#snippet empty()}
        <EmptyPlaceholder text={$t('no_locked_photos_message')} title={$t('nothing_here_yet')} class="mx-auto mt-10" />
      {/snippet}
    </Timeline>
  {/if}
</UserPageLayout>

<!-- Multi-selection mode app bar -->
{#if assetMultiSelectManager.selectionActive}
  <AssetSelectControlBar>
    {const Actions = $derived(getAssetBulkActions($t))}
    <SelectAllAction withText {timelineManager} assetInteraction={assetMultiSelectManager} />
    <SetVisibilityAction unlock onVisibilitySet={handleMoveOffLockedFolder} />
    <ButtonContextMenu icon={mdiDotsVertical} title={$t('menu')}>
      <DownloadAction menuItem />
      <ActionMenuItem action={Actions.ChangeDate} />
      <ActionMenuItem action={Actions.ChangeLocation} />
      <DeleteAssetsAction menuItem force onAssetDelete={(assetIds) => timelineManager.removeAssets(assetIds)} />
    </ButtonContextMenu>
  </AssetSelectControlBar>
{/if}
