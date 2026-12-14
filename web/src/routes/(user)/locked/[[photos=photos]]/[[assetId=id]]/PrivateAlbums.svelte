<script lang="ts">
  import { onMount } from 'svelte';
  import { Route } from '#lib/route.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getBaseUrl } from '@immich/sdk';

  type Item = { id: string; name: string; paths: string[]; sources: string[] };
  let items = $state<Item[]>([]);
  let checked = $state<string[]>([]);
  let folder = $state('');
  let query = $state('');
  let path = $state('');
  let limit = $state(96);
  let busy = $state(true);
  let failed = $state(false);
  let closed = false;
  const controller = new AbortController();
  const names = (item: Item) => [
    ...item.paths.map((p) => 'Privat/' + p),
    ...item.sources.map((p) => 'Alben/' + p.replaceAll(/\s*\/\s*/g, '/')),
  ];
  const folders = $derived.by(() => {
    const paths = new Set<string>();
    for (const item of items) {
      for (const name of names(item)) {
        const parts = name.split('/');
        for (let i = 1; i <= parts.length; i++) {
          paths.add(parts.slice(0, i).join('/'));
        }
      }
    }
    return [...paths].sort((a, b) => a.localeCompare(b));
  });
  const visible = $derived(
    items.filter((item) => {
      const albums = names(item);
      return (
        (!folder || albums.some((name) => name === folder || name.startsWith(folder + '/'))) &&
        [item.name, ...albums].some((value) => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
      );
    }),
  );

  function close() {
    closed = true;
    controller.abort();
    items = [];
    checked = [];
    path = query = folder = '';
  }

  async function refresh(remove?: boolean) {
    busy = true;
    failed = false;
    const url = getBaseUrl() + '/assets/private-albums';
    try {
      if (remove !== undefined) {
        const response = await fetch(url, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: checked, path: remove ? folder.slice(7) : path, remove }),
        });
        if (!response.ok) {
          throw new Error();
        }
        checked = [];
        path = '';
      }
      const result = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!result.ok) {
        throw new Error();
      }
      const rows: Item[] = await result.json();
      if (!closed) {
        items = rows;
        if (!folders.includes(folder)) {
          folder = '';
        }
      }
    } catch {
      items = [];
      checked = [];
      failed = true;
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    void refresh();
    return close;
  });

  function reset() {
    checked = [];
    limit = 96;
  }
</script>

<section class="space-y-4 p-3 text-dark">
  <div class="flex flex-wrap gap-3">
    <select aria-label="Album" class="max-w-full rounded border p-2" bind:value={folder} onchange={reset}>
      <option value="">Alle gesperrten Medien</option>
      {#each folders as name (name)}
        <option value={name}>{name}</option>
      {/each}
    </select>
    <input
      class="rounded border p-2"
      type="search"
      placeholder="Dateiname oder Albumpfad"
      aria-label="Suche"
      bind:value={query}
      oninput={reset}
    />
    <span class="p-2">{visible.length} Treffer</span>
  </div>
  {#if failed}
    <button onclick={() => refresh()}>Fehler beim Zugriff – erneut versuchen</button>
  {:else if busy}
    <p>Laden …</p>
  {:else}
    <div class="flex flex-wrap items-center gap-3">
      <input
        class="rounded border p-2"
        aria-label="Privater Albumpfad"
        placeholder="Reisen/2026/Berlin"
        maxlength="400"
        bind:value={path}
      />
      <button
        class="rounded border p-2 disabled:opacity-50"
        disabled={!path.trim() || !checked.length || checked.length > 1000}
        onclick={() => refresh(false)}
      >
        Privat hinzufügen ({checked.length})
      </button>
      {#if folder.startsWith('Privat/')}
        <button
          class="rounded border p-2 disabled:opacity-50"
          disabled={!checked.length || checked.length > 1000}
          onclick={() => refresh(true)}
        >
          Nur aus diesem Album entfernen
        </button>
      {/if}
    </div>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {#each visible.slice(0, limit) as item (item.id)}
        <div>
          <a href={Route.locked() + '/photos/' + item.id}>
            <img
              class="aspect-square w-full rounded object-cover"
              loading="lazy"
              src={getAssetMediaUrl({ id: item.id })}
              alt={item.name}
            />
          </a>
          <label class="flex gap-2">
            <input type="checkbox" value={item.id} bind:group={checked} /><span class="truncate">{item.name}</span>
          </label>
        </div>
      {/each}
    </div>
    {#if limit < visible.length}
      <button onclick={() => (limit += 96)}>Mehr anzeigen</button>
    {/if}
  {/if}
</section>
