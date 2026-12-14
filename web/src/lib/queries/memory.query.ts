import { privateSession } from '#lib/managers/private-session.svelte.ts';
import { asMutation, queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import {
  MemoryType,
  deleteMemory,
  memoriesStatistics,
  removeMemoryAssets,
  searchMemories,
  updateMemory,
  type MemoryResponseDto,
} from '@immich/sdk';
import { queryOptions, type MutationMeta } from '@tanstack/svelte-query';

export type MemoryFilters = Parameters<typeof searchMemories>[0];

const birthdaysFirst = (memories: MemoryResponseDto[]) =>
  [...memories].sort((a, b) => Number(b.type === MemoryType.Birthday) - Number(a.type === MemoryType.Birthday));

export const searchMemoriesQuery = (filters: MemoryFilters) => {
  const active = privateSession.library && privateSession.active;
  const key = QueryKeys.memories(filters);
  return queryOptions({
    queryKey: active ? [...key, 'private'] : key,
    gcTime: active ? 0 : undefined,
    queryFn: ({ signal }) => searchMemories(filters, { signal, ...(active ? { headers: { 'x-immich-include-locked': '1' } } : {}) }),
    select: filters.$for ? birthdaysFirst : undefined,
  });
};

export const memoriesStatisticsQuery = (filters: MemoryFilters) => {
  const active = privateSession.library && privateSession.active;
  const key = QueryKeys.memoryStatistics(filters);
  return queryOptions({
    queryKey: active ? [...key, 'private'] : key,
    gcTime: active ? 0 : undefined,
    queryFn: ({ signal }) => memoriesStatistics(filters, { signal, ...(active ? { headers: { 'x-immich-include-locked': '1' } } : {}) }),
    select: ({ total }) => total,
  });
};

export const updateMemoryMutation = (meta?: MutationMeta) =>
  asMutation(updateMemory, {
    onSuccess: (memory) => {
      updateCachedMemories((memories) =>
        memories.map((item) => (item.id === memory.id ? { ...memory, assets: item.assets } : item)),
      );
      return queryClient.invalidateQueries({
        queryKey: QueryKeys.memories(),
        predicate: ({ queryKey }) =>
          queryKey.some((part) => typeof part === 'object' && part !== null && 'isSaved' in part),
        refetchType: 'none',
      });
    },
    meta,
  });

export const deleteMemoryMutation = (meta?: MutationMeta) =>
  asMutation(deleteMemory, {
    onSuccess: (_, [{ id }]) => {
      updateCachedMemories((memories) => memories.filter((memory) => memory.id !== id));
      return queryClient.invalidateQueries({ queryKey: QueryKeys.memoryStatistics() });
    },
    meta,
  });

export const removeMemoryAssetsMutation = () =>
  asMutation(removeMemoryAssets, {
    onSuccess: (_, [{ id, bulkIdsDto }]) => {
      const ids = new Set(bulkIdsDto.ids);
      updateCachedMemories((memories) =>
        memories.map((memory) =>
          memory.id === id ? { ...memory, assets: memory.assets.filter((asset) => !ids.has(asset.id)) } : memory,
        ),
      );
    },
  });

export const updateCachedMemories = (update: (memories: MemoryResponseDto[]) => MemoryResponseDto[]) =>
  queryClient.setQueriesData<MemoryResponseDto[]>(
    { queryKey: QueryKeys.memories(), predicate: ({ state }) => Array.isArray(state.data) },
    (memories) => memories && update(memories),
  );
