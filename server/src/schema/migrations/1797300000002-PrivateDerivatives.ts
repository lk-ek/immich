import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE VIEW immich_private_search_album AS
      SELECT "albumId", "assetId" FROM album_asset
      UNION ALL SELECT m.album,m.asset FROM immich_private_membership m
      JOIN asset a ON a.id=m.asset AND a.visibility='locked'
      JOIN album b ON b.id=m.album AND b."deletedAt" IS NULL
      JOIN album_user u ON u."albumId"=m.album AND u."userId"=a."ownerId";
    CREATE FUNCTION immich_private_refresh_face() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE person SET "updatedAt"=now()
        WHERE "faceAssetId" IN (SELECT id FROM asset_face WHERE "assetId"=NEW.id);
      UPDATE memory SET "updatedAt"=now()
        WHERE id IN (SELECT "memoriesId" FROM memory_asset WHERE "assetId"=NEW.id);
      RETURN NULL;
    END $$;
    CREATE TRIGGER immich_private_refresh_face AFTER UPDATE OF visibility ON asset FOR EACH ROW
      WHEN (OLD.visibility IS DISTINCT FROM NEW.visibility AND (NEW.visibility='locked' OR OLD.visibility='locked'))
      EXECUTE FUNCTION immich_private_refresh_face();
    CREATE FUNCTION immich_private_face_change() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      NEW."thumbnailPath":='';
      RETURN NEW;
    END $$;
    CREATE TRIGGER immich_private_face_change BEFORE UPDATE OF "faceAssetId" ON person FOR EACH ROW
      WHEN (OLD."faceAssetId" IS DISTINCT FROM NEW."faceAssetId") EXECUTE FUNCTION immich_private_face_change();
    UPDATE person SET "updatedAt"=now() WHERE "faceAssetId" IN (
      SELECT f.id FROM asset_face f JOIN asset a ON a.id=f."assetId" WHERE a.visibility='locked');
    UPDATE asset SET "updatedAt"=now() WHERE id IN (SELECT asset FROM immich_private_saved WHERE previous='hidden');
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    DROP VIEW immich_private_search_album;
    DROP TRIGGER immich_private_refresh_face ON asset;
    DROP TRIGGER immich_private_face_change ON person;
    DROP FUNCTION immich_private_refresh_face(), immich_private_face_change();
  `.execute(db);
}
