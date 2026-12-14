import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION immich_private_transition() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.visibility = 'locked' THEN
        IF NEW."livePhotoVideoId" IS NOT NULL THEN
          UPDATE asset SET visibility='locked' WHERE id=NEW."livePhotoVideoId" AND "ownerId"=NEW."ownerId" AND visibility='hidden';
        END IF;
        INSERT INTO immich_private_saved VALUES (NEW.id, OLD.visibility);
        INSERT INTO immich_private_membership
          SELECT NEW.id,a.id,coalesce(a."albumThumbnailAssetId"=NEW.id,false)
          FROM album_asset aa JOIN album a ON a.id=aa."albumId" WHERE aa."assetId"=NEW.id;
        IF pg_trigger_depth()>1 THEN
          INSERT INTO album_asset_audit ("assetId","albumId")
            SELECT NEW.id,"albumId" FROM album_asset WHERE "assetId"=NEW.id;
        END IF;
        DELETE FROM album_asset WHERE "assetId"=NEW.id;
        UPDATE album SET "albumThumbnailAssetId"=NULL WHERE "albumThumbnailAssetId"=NEW.id;
        DELETE FROM shared_link_asset WHERE "assetId"=NEW.id;
        INSERT INTO asset_audit ("assetId","ownerId") VALUES (NEW.id,NEW."ownerId");
      ELSIF OLD.visibility = 'locked' THEN
        IF current_setting('immich_private.unlock_owner',true) IS DISTINCT FROM OLD."ownerId"::text
          AND NOT (pg_trigger_depth()>1 AND NEW.visibility='hidden' AND EXISTS(
            SELECT FROM immich_private_saved WHERE asset=NEW.id AND previous='hidden'))
        THEN RAISE EXCEPTION 'Elevated session required'; END IF;
        IF EXISTS(SELECT FROM immich_private_saved WHERE asset=NEW.id AND previous='hidden')
          AND EXISTS(SELECT FROM asset WHERE "livePhotoVideoId"=NEW.id AND visibility='locked')
        THEN RAISE EXCEPTION 'Unlock the Live Photo first'; END IF;
        IF NEW.visibility='timeline' THEN
          NEW.visibility := coalesce((SELECT previous FROM immich_private_saved WHERE asset=NEW.id),NEW.visibility);
        END IF;
        DELETE FROM immich_private_saved WHERE asset=NEW.id;

      END IF;
      RETURN NEW;
    END $$;
    CREATE INDEX immich_private_stack_locked ON asset ("stackId") WHERE visibility='locked' AND "stackId" IS NOT NULL;
    CREATE FUNCTION immich_private_cover_check() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM FROM asset WHERE id=NEW."albumThumbnailAssetId" AND visibility!='locked' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Album cover unavailable'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER immich_private_cover BEFORE INSERT OR UPDATE OF "albumThumbnailAssetId" ON album
      FOR EACH ROW WHEN (NEW."albumThumbnailAssetId" IS NOT NULL) EXECUTE FUNCTION immich_private_cover_check();
    UPDATE asset SET "updatedAt"=now() WHERE visibility='locked';
    UPDATE asset_exif SET "updatedAt"=now() WHERE "assetId" IN (SELECT id FROM asset WHERE visibility='locked');
    INSERT INTO asset_audit ("assetId","ownerId") SELECT id,"ownerId" FROM asset WHERE visibility='locked';
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    DROP TRIGGER immich_private_cover ON album;
    DROP FUNCTION immich_private_cover_check();
    DROP INDEX immich_private_stack_locked;
    CREATE OR REPLACE FUNCTION immich_private_transition() RETURNS trigger LANGUAGE plpgsql AS $$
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
  `.execute(db);
}
