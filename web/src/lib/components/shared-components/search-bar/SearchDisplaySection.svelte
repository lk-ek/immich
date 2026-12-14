<script lang="ts">
  import { searchManager } from '#lib/managers/search-manager.svelte.ts';
  import { Text } from '@immich/ui';
  import { t } from 'svelte-i18n';
  import SearchButton from './SearchButton.svelte';

  const scopes = [false, 'only', true] as const;
  let filters = $derived(searchManager.filter.display);
</script>

<div id="display-options-selection">
  <fieldset>
    <Text class="py-5" fontWeight="medium">{$t('library')}</Text>
    <div class="mb-4 flex flex-wrap gap-2">
      {#each scopes as scope}
        <SearchButton
          checked
          active={(filters.includeLocked ?? false) === scope}
          onclick={() => {
            filters.includeLocked = scope;
            if (scope === 'only') filters.isArchive = false;
          }}
        >
          {#if scope === false}
            {$t('library')}
          {:else if scope === 'only'}
            {$t('locked_folder')}
          {:else}
            {$t('library')} + {$t('locked_folder')}
          {/if}
        </SearchButton>
      {/each}
    </div>
    <div class="flex flex-wrap gap-2">
      <SearchButton checked active={filters.isFavorite} onclick={() => (filters.isFavorite = !filters.isFavorite)}>
        {$t('favorites')}
      </SearchButton>
      {#if filters.includeLocked !== 'only'}
        <SearchButton checked active={filters.isArchive} onclick={() => (filters.isArchive = !filters.isArchive)}>
          {$t('archive')}
        </SearchButton>
      {/if}
      <SearchButton
        checked
        active={filters.isNotInAlbum}
        onclick={() => (filters.isNotInAlbum = !filters.isNotInAlbum)}
      >
        {$t('search_filter_display_option_not_in_album')}
      </SearchButton>
    </div>
  </fieldset>
</div>
