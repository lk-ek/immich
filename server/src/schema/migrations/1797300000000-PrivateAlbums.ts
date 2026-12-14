import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE TABLE immich_private_saved (
      asset uuid PRIMARY KEY REFERENCES public.asset(id) ON DELETE CASCADE,
      previous asset_visibility_enum NOT NULL
    );
    CREATE TABLE immich_private_membership (
      asset uuid REFERENCES public.asset(id) ON DELETE CASCADE,
      album uuid REFERENCES public.album(id) ON DELETE CASCADE,
      cover boolean NOT NULL,
      PRIMARY KEY(asset,album)
    );
    CREATE TABLE immich_private_collection (
      asset uuid REFERENCES public.asset(id) ON DELETE CASCADE,
      path text NOT NULL,
      PRIMARY KEY(asset,path)
    );
    CREATE INDEX private_asset_album_lookup ON album_asset ("assetId");
    CREATE INDEX private_asset_link_lookup ON shared_link_asset ("assetId");
    CREATE INDEX private_asset_cover_lookup ON album ("albumThumbnailAssetId");
    CREATE FUNCTION immich_private_transition() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.visibility = 'locked' THEN
        IF NEW."livePhotoVideoId" IS NOT NULL THEN
          UPDATE asset SET visibility='locked' WHERE id=NEW."livePhotoVideoId" AND "ownerId"=NEW."ownerId" AND visibility='hidden';
        END IF;
        INSERT INTO immich_private_saved VALUES (NEW.id, OLD.visibility);
        INSERT INTO immich_private_membership
          SELECT NEW.id,a.id,coalesce(a."albumThumbnailAssetId"=NEW.id,false)
          FROM album_asset aa JOIN album a ON a.id=aa."albumId" WHERE aa."assetId"=NEW.id;
        DELETE FROM album_asset WHERE "assetId"=NEW.id;
        UPDATE album SET "albumThumbnailAssetId"=NULL WHERE "albumThumbnailAssetId"=NEW.id;
        DELETE FROM shared_link_asset WHERE "assetId"=NEW.id;
        INSERT INTO asset_audit ("assetId","ownerId") VALUES (NEW.id,NEW."ownerId");
      ELSIF OLD.visibility = 'locked' THEN
        IF EXISTS(SELECT FROM immich_private_saved WHERE asset=NEW.id AND previous='hidden')
          AND EXISTS(SELECT FROM asset WHERE "livePhotoVideoId"=NEW.id AND visibility='locked')
        THEN RAISE EXCEPTION 'Unlock the Live Photo first'; END IF;
        IF NEW.visibility='timeline' THEN
          NEW.visibility := coalesce((SELECT previous FROM immich_private_saved WHERE asset=NEW.id),NEW.visibility);
        END IF;
        DELETE FROM immich_private_saved WHERE asset=NEW.id;
        DELETE FROM immich_private_collection WHERE asset=NEW.id;
      END IF;
      RETURN NEW;
    END $$;
    CREATE FUNCTION immich_private_restore() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."livePhotoVideoId" IS NOT NULL THEN
        UPDATE asset SET visibility='hidden' WHERE id=NEW."livePhotoVideoId" AND "ownerId"=NEW."ownerId"
          AND visibility='locked' AND EXISTS (SELECT FROM immich_private_saved WHERE asset=NEW."livePhotoVideoId" AND previous='hidden');
      END IF;
      UPDATE asset_exif SET "updatedAt"=now() WHERE "assetId"=NEW.id;
      UPDATE asset_edit SET "updatedAt"=now() WHERE "assetId"=NEW.id;
      UPDATE asset_ocr SET "updatedAt"=now() WHERE "assetId"=NEW.id;
      UPDATE asset_metadata SET "updatedAt"=now() WHERE "assetId"=NEW.id;
      UPDATE memory_asset SET "updatedAt"=now() WHERE "assetId"=NEW.id;
      INSERT INTO album_asset ("assetId","albumId")
        SELECT NEW.id,m.album FROM immich_private_membership m
        JOIN album_user u ON u."albumId"=m.album AND u."userId"=NEW."ownerId"
        JOIN album a ON a.id=m.album
        WHERE m.asset=NEW.id AND u.role IN ('owner','editor') AND a."deletedAt" IS NULL
        ON CONFLICT DO NOTHING;
      UPDATE album a SET "albumThumbnailAssetId"=NEW.id FROM immich_private_membership m
        WHERE m.asset=NEW.id AND m.album=a.id AND m.cover AND a."albumThumbnailAssetId" IS NULL
        AND EXISTS(SELECT FROM album_asset WHERE "albumId"=a.id AND "assetId"=NEW.id);
      DELETE FROM immich_private_membership WHERE asset=NEW.id;
      RETURN NULL;
    END $$;
    CREATE TRIGGER private_transition BEFORE UPDATE OF visibility ON asset FOR EACH ROW
      WHEN (OLD.visibility IS DISTINCT FROM NEW.visibility)
      EXECUTE FUNCTION immich_private_transition();
    CREATE TRIGGER private_restore AFTER UPDATE OF visibility ON asset FOR EACH ROW
      WHEN (OLD.visibility='locked' AND NEW.visibility!='locked')
      EXECUTE FUNCTION immich_private_restore();
    CREATE FUNCTION immich_private_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM FROM asset WHERE id=NEW."assetId" AND visibility!='locked' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Asset unavailable'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER private_album_guard BEFORE INSERT OR UPDATE OF "assetId" ON album_asset
      FOR EACH ROW EXECUTE FUNCTION immich_private_guard();
    CREATE TRIGGER private_link_guard BEFORE INSERT OR UPDATE OF "assetId" ON shared_link_asset
      FOR EACH ROW EXECUTE FUNCTION immich_private_guard();
    INSERT INTO immich_private_membership
      SELECT aa."assetId",aa."albumId",false FROM album_asset aa JOIN asset a ON a.id=aa."assetId"
      WHERE a.visibility='locked';
    DELETE FROM album_asset USING asset WHERE "assetId"=asset.id AND asset.visibility='locked';
    DELETE FROM shared_link_asset USING asset WHERE "assetId"=asset.id AND asset.visibility='locked';
    UPDATE album SET "albumThumbnailAssetId"=NULL FROM asset WHERE "albumThumbnailAssetId"=asset.id AND asset.visibility='locked';
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    DO $$ BEGIN
      IF EXISTS(SELECT FROM immich_private_saved) OR EXISTS(SELECT FROM immich_private_membership)
        OR EXISTS(SELECT FROM immich_private_collection) THEN RAISE EXCEPTION 'Private albums still in use'; END IF;
    END $$;
    DROP INDEX private_asset_album_lookup, private_asset_link_lookup, private_asset_cover_lookup;
    DROP TRIGGER private_transition ON asset;
    DROP TRIGGER private_restore ON asset;
    DROP TRIGGER private_album_guard ON album_asset;
    DROP TRIGGER private_link_guard ON shared_link_asset;
    DROP FUNCTION immich_private_transition(), immich_private_restore(), immich_private_guard();
    DROP TABLE immich_private_collection, immich_private_membership, immich_private_saved;
  `.execute(db);
}
