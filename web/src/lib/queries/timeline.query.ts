import { libraryScope } from '#lib/managers/private-session.svelte.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import { getTimeBucket, getTimeBuckets } from '@immich/sdk';
import { queryOptions } from '@tanstack/svelte-query';

type TimeBucketsParams = Parameters<typeof getTimeBuckets>[0];
type TimeBucketParams = Parameters<typeof getTimeBucket>[0];

export const getTimeBucketsQuery = (params: TimeBucketsParams) => {
  const scope = libraryScope();
  return queryOptions({
    queryKey: [...QueryKeys.timeBuckets(params), ...scope.key],
    queryFn: ({ signal }) => getTimeBuckets(params, { signal, ...scope.options }),
    staleTime: 0,
    gcTime: 0,
  });
};

export const getTimeBucketQuery = (params: TimeBucketParams) => {
  const scope = libraryScope();
  return queryOptions({
    queryKey: [...QueryKeys.timeBucket(params), ...scope.key],
    queryFn: ({ signal }) => getTimeBucket(params, { signal, ...scope.options }),
    staleTime: 0,
    gcTime: 0,
  });
};
