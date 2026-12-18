import { sql, type SqlBool } from 'kysely';

export const standaloneAsset = sql<SqlBool>`(asset.visibility!='locked' or not exists
  (select from immich_private_saved ips where ips.asset=asset.id and ips.previous='hidden'))`;

export function libraryVisibility(owner: string, timelineOnly: boolean) {
  const ordinary = timelineOnly ? sql`asset.visibility='timeline'` : sql`asset.visibility in ('timeline','archive')`;
  return sql<SqlBool>`(${ordinary} or (asset.visibility='locked' and asset."ownerId"=${owner} and ${standaloneAsset}))`;
}

export const regularAlbums = sql<{ albumId: string; assetId: string }>`album_asset`.as('album_asset');
export const searchAlbums = sql<{ albumId: string; assetId: string }>`immich_private_search_album`.as('album_asset');

export const anyAlbum = sql<SqlBool>`(exists (select from immich_private_search_album ma where ma."assetId"=asset.id)
  or (asset.visibility='locked' and exists (select from immich_private_collection mc where mc.asset=asset.id)))`;

export const memoryCandidate = sql<SqlBool>`asset.visibility in ('timeline', 'locked') and ${standaloneAsset}`;

export const memoryVisible = (unlocked: boolean) => sql<SqlBool>`(asset.visibility='timeline'
  or (${unlocked} and asset.visibility='locked' and asset."ownerId"=memory."ownerId" and ${standaloneAsset}))`;
