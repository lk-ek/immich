BEGIN READ ONLY;
WITH a AS (
  SELECT x.id,x.visibility,x.type,s.previous,
         EXISTS(SELECT FROM asset_file f WHERE f."assetId"=x.id AND f.type='preview') AS preview,
         EXISTS(SELECT FROM smart_search e WHERE e."assetId"=x.id) AS embedding
  FROM asset x LEFT JOIN immich_private_saved s ON s.asset=x.id WHERE x."deletedAt" IS NULL
)
SELECT visibility,type,previous,count(*) AS total,count(*) FILTER(WHERE embedding) AS embeddings,
 count(*) FILTER(WHERE NOT preview) AS no_preview,
 count(*) FILTER(WHERE preview AND NOT embedding AND visibility!='hidden' AND previous IS DISTINCT FROM 'hidden') AS missing_with_preview
FROM a GROUP BY 1,2,3 ORDER BY 1,2,3;

WITH preferred AS (
  SELECT p."ownerId",p."personGroupId" FROM person p JOIN asset_face f ON f.id=p."faceAssetId"
  JOIN asset a ON a.id=f."assetId" WHERE a.visibility='locked'
), candidates AS (
  SELECT p.*, EXISTS (
    SELECT FROM asset_face f JOIN asset a ON a.id=f."assetId"
    WHERE f."personGroupId"=p."personGroupId" AND a."ownerId"=p."ownerId" AND a.visibility='timeline'
      AND f."isVisible" AND f."deletedAt" IS NULL AND a."deletedAt" IS NULL AND NOT a."isOffline"
      AND EXISTS(SELECT FROM asset_file af WHERE af."assetId"=a.id AND af.type='preview')
  ) AS available FROM preferred p
)
SELECT count(*) AS locked_preferred,count(*) FILTER(WHERE available) AS with_alternative,
count(*) FILTER(WHERE NOT available) AS without_alternative FROM candidates;

SELECT
 (SELECT count(*) FROM album_asset m JOIN asset a ON a.id=m."assetId" WHERE a.visibility='locked') AS unexpected_album_links,
 (SELECT count(*) FROM shared_link_asset m JOIN asset a ON a.id=m."assetId" WHERE a.visibility='locked') AS unexpected_shares,
 (SELECT count(*) FROM album b JOIN asset a ON a.id=b."albumThumbnailAssetId" WHERE a.visibility='locked') AS unexpected_album_covers,
 (SELECT count(*) FROM immich_private_saved s JOIN asset a ON a.id=s.asset WHERE a.visibility!='locked') AS unexpected_saved,
 (SELECT count(*) FROM immich_private_saved s WHERE s.previous='hidden' AND NOT EXISTS
    (SELECT FROM asset a WHERE a."livePhotoVideoId"=s.asset AND a.visibility='locked')) AS orphan_motion,
 (SELECT count(*) FROM asset a JOIN asset v ON v.id=a."livePhotoVideoId" WHERE a.visibility='locked' AND v.visibility!='locked') AS check_motion_links,
 (SELECT count(*) FROM memory_asset m JOIN asset a ON a.id=m."assetId" WHERE a.visibility='locked') AS preserved_memory_links,
 (SELECT count(*) FROM immich_private_membership) AS preserved_album_links;
ROLLBACK;
