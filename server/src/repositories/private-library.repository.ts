import { AssetVisibility } from 'src/enum.js';
import { sql, type Kysely } from 'kysely';
import type { DB } from 'src/schema/index.js';

export async function privateAlbums(db: Kysely<DB>, owner: string) {
  const result = await sql<{ id: string; name: string; paths: string[]; sources: string[] }>`
    SELECT a.id, a."originalFileName" AS name,
      ARRAY(SELECT path FROM immich_private_collection WHERE asset=a.id ORDER BY path) AS paths,
      ARRAY(SELECT b."albumName" FROM immich_private_membership m JOIN album b ON b.id=m.album
        JOIN album_user u ON u."albumId"=b.id AND u."userId"=a."ownerId"
        WHERE m.asset=a.id AND b."deletedAt" IS NULL ORDER BY b."albumName") AS sources
    FROM asset a WHERE a."ownerId"=${owner} AND a.visibility='locked' AND a."deletedAt" IS NULL
      AND NOT EXISTS (SELECT FROM immich_private_saved WHERE asset=a.id AND previous='hidden')
    ORDER BY a."fileCreatedAt" DESC,a.id
  `.execute(db);
  return result.rows;
}

export async function editPrivateAlbums(db: Kysely<DB>, owner: string, ids: string[], path: string, remove: boolean) {
  return db.transaction().execute(async (trx) => {
    const rows = await trx
      .selectFrom('asset')
      .select('id')
      .where('id', 'in', ids)
      .where('ownerId', '=', owner)
      .where('visibility', '=', AssetVisibility.Locked)
      .where('deletedAt', 'is', null)
      .orderBy('id')
      .forUpdate()
      .execute();
    if (rows.length !== ids.length) {
      return false;
    }
    if (remove) {
      await sql`DELETE FROM immich_private_collection WHERE path=${path} AND asset=ANY(${ids}::uuid[])`.execute(trx);
    } else {
      await sql`INSERT INTO immich_private_collection SELECT unnest(${ids}::uuid[]),${path} ON CONFLICT DO NOTHING`.execute(
        trx,
      );
    }
    return true;
  });
}

export async function savedMemberships(db: Kysely<DB>, owner: string, albums: string[], ids: string[]) {
  const { rows } = await sql<{ asset: string }>`
    SELECT m.asset FROM immich_private_membership m
    JOIN asset a ON a.id=m.asset
    JOIN album b ON b.id=m.album
    JOIN album_user u ON u."albumId"=m.album AND u."userId"=a."ownerId"
    WHERE a."ownerId"=${owner} AND a.visibility='locked' AND a."deletedAt" IS NULL
      AND b."deletedAt" IS NULL AND u.role IN ('owner','editor')
      AND m.album=ANY(${albums}::uuid[]) AND m.asset=ANY(${ids}::uuid[])
    GROUP BY m.asset HAVING count(*)=${albums.length}
  `.execute(db);
  return new Set(rows.map(({ asset }) => asset));
}
