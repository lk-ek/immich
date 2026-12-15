import { sql, Kysely, PostgresDialect } from 'kysely';
import { libraryVisibility, memoryVisible } from './server/src/utils/private-visibility.ts';
import { privateLibraryOwner, canViewPrivate } from './server/src/utils/private-access.ts';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const [_, up, __, down] = fs
  .readFileSync('server/src/schema/migrations/1797300000000-PrivateAlbums.ts', 'utf8')
  .split('`');
await db.exec(`CREATE TYPE asset_visibility_enum AS ENUM ('timeline','archive','locked','hidden');
CREATE TABLE asset(id uuid primary key, "ownerId" uuid,visibility asset_visibility_enum);
CREATE TABLE album(id uuid primary key,"albumThumbnailAssetId" uuid,"deletedAt" timestamp);
CREATE TABLE album_asset("assetId" uuid,"albumId" uuid,primary key("assetId","albumId"));
CREATE TABLE shared_link_asset("assetId" uuid);
CREATE TABLE album_user("albumId" uuid,"userId" uuid,role text);
CREATE TABLE asset_audit("assetId" uuid,"ownerId" uuid);
INSERT INTO asset SELECT gen_random_uuid(),gen_random_uuid(),'archive';
INSERT INTO album SELECT gen_random_uuid(),id,null FROM asset;
INSERT INTO album_user SELECT album.id,asset."ownerId",'owner' FROM album,asset;
INSERT INTO album_asset SELECT asset.id,album.id FROM album,asset;
INSERT INTO shared_link_asset SELECT id FROM asset;`);
await db.exec('ALTER TABLE asset ADD COLUMN "livePhotoVideoId" uuid');
for (const t of ['asset_exif', 'asset_edit', 'asset_ocr', 'asset_metadata', 'memory_asset'])
  await db.exec('CREATE TABLE ' + t + ' ("assetId" uuid,"updatedAt" timestamp)');
await db.exec(up);
const [, upgrade, , rollback] = fs
  .readFileSync('server/src/schema/migrations/1797300000001-PrivateAlbumSync.ts', 'utf8')
  .split('`');
await db.exec(
  'ALTER TABLE asset ADD COLUMN "stackId" uuid, ADD COLUMN "updatedAt" timestamp; CREATE TABLE album_asset_audit ("assetId" uuid, "albumId" uuid)',
);
await db.exec(upgrade);
const [, derivatives, , revert] = fs.readFileSync('server/src/schema/migrations/1797300000002-PrivateDerivatives.ts','utf8').split('`');
await db.exec(`CREATE TABLE person ("faceAssetId" uuid, "updatedAt" timestamp, "thumbnailPath" text);
CREATE TABLE asset_face (id uuid, "assetId" uuid);
CREATE TABLE memory (id uuid, "updatedAt" timestamp, "ownerId" uuid);
ALTER TABLE memory_asset ADD COLUMN "memoriesId" uuid;
INSERT INTO asset_face SELECT gen_random_uuid(),id FROM asset;
INSERT INTO person SELECT id,null,'chosen.jpg' FROM asset_face;
INSERT INTO memory SELECT gen_random_uuid(),null,"ownerId" FROM asset;
INSERT INTO memory_asset SELECT asset.id, null,memory.id FROM asset,memory;`);
await db.exec(`CREATE TABLE smart_search ("assetId" uuid, embedding real[]);
INSERT INTO smart_search SELECT id, ARRAY[0.5,0.25]::real[] FROM asset;`);
const snapshot = async () => (await db.query(`select m."memoriesId", m."assetId", s.embedding, p."faceAssetId"
  from memory_asset m join smart_search s using ("assetId") join asset_face f using ("assetId")
  join person p on p."faceAssetId"=f.id`)).rows;
const original = await snapshot();
assert.equal(original.length, 1);
await db.exec(derivatives);
await db.exec("update asset set visibility='locked'");
const count = async (t) => (await db.query('select * from ' + t)).rows.length;
assert.equal(await count('album_asset'), 0);
assert.equal(await count('immich_private_search_album'), 1);
assert.equal(await count('person p join asset_face f on f.id=p."faceAssetId" where p."updatedAt" is not null'),1);
assert.equal(await count('memory_asset'),1);
const compiler = new Kysely({ dialect: new PostgresDialect({ pool: {} }) });
async function query(statement) {
  const { sql, parameters } = statement.compile(compiler);
  return (await db.query(sql, [...parameters])).rows;
}
for (const unlocked of [false,true]) {
  const result = await query(sql`select asset.id from memory_asset join asset on asset.id="assetId"
    join memory on memory.id="memoriesId" where ${memoryVisible(unlocked)}`);
  assert.equal(result.length,Number(unlocked));
}
assert.equal(await count('shared_link_asset'), 0);
await db.exec(
  'ALTER TABLE asset ADD COLUMN "originalFileName" text, ADD COLUMN "deletedAt" timestamp, ADD COLUMN "fileCreatedAt" timestamp; ALTER TABLE album ADD COLUMN "albumName" text;',
);
await db.exec("INSERT INTO immich_private_collection SELECT id,'Test/A' FROM asset");
const read = fs
  .readFileSync('server/src/repositories/private-library.repository.ts', 'utf8')
  .split('async function privateAlbums')[1]
  .split('`')[1]
  .replace('${owner}', '$1');
const owner = (await db.query('select "ownerId" from asset')).rows[0].ownerId;
assert.deepEqual((await db.query(read, [owner])).rows[0].paths, ['Test/A']);
assert.equal((await db.query(read, ['00000000-0000-0000-0000-000000000000'])).rows.length, 0);
assert.equal(await count('immich_private_membership'), 1);
await assert.rejects(db.exec('INSERT INTO album_asset SELECT asset.id,album.id FROM album,asset'));
await assert.rejects(db.exec(down));
const [asset] = (await db.query('select id from asset')).rows;
const [album] = (await db.query('select id from album')).rows;
const saved = fs
  .readFileSync('server/src/repositories/private-library.repository.ts', 'utf8')
  .split('async function savedMemberships')[1]
  .split('`')[1]
  .replace('${owner}', '$1')
  .replace('${albums}', '$2')
  .replace('${ids}', '$3')
  .replace('${albums.length}', '$4');
const unknown = '00000000-0000-0000-0000-000000000000';
assert.equal((await db.query(saved, [owner, [album.id], [asset.id], 1])).rows.length, 1);
assert.equal((await db.query(saved, [unknown, [album.id], [asset.id], 1])).rows.length, 0);
assert.equal((await db.query(saved, [owner, [album.id, unknown], [asset.id], 2])).rows.length, 0);
await assert.rejects(db.exec('UPDATE album SET "albumThumbnailAssetId"=(SELECT id FROM asset)'));
await assert.rejects(db.exec("update asset set visibility='timeline'"));
await db.exec('begin');
await db.query("SELECT set_config('immich_private.unlock_owner',$1,true)", [owner]);
await db.exec("update asset set visibility='timeline';commit");
assert.equal((await db.query(read, [owner])).rows.length, 0);
assert.equal(await count('immich_private_collection'), 1);
assert.equal(await count('album_asset'), 1);
assert.equal((await db.query('select visibility from asset')).rows[0].visibility, 'archive');
await db.exec(
  "insert into asset select gen_random_uuid(), \"ownerId\", 'hidden',null,null,null,null,null,null from asset; update asset set \"livePhotoVideoId\"=(select id from asset where visibility='hidden') where visibility='archive'; update asset set visibility='locked' where visibility='archive'",
);
assert.equal(await count("asset where visibility='locked'"), 2);
const session = { user: { id: owner }, session: { hasElevatedPermission: true } };
assert.equal(privateLibraryOwner(session, true), owner);
for (const change of [{ session: undefined }, { session: { hasElevatedPermission: false } }, { apiKey: {} }, { sharedLink: {} }]) {
  const auth = { ...session, ...change };
  assert.equal(canViewPrivate(auth), false);
  assert.throws(() => privateLibraryOwner(auth, true), { name: 'UnauthorizedException' });
  assert.equal(privateLibraryOwner(auth, false), undefined);
}
assert.equal(privateLibraryOwner(session, false), undefined);
for (const timeline of [false, true]) {
  const visible = (id) => query(sql`select id from asset where ${libraryVisibility(id, timeline)}`);
  assert.deepEqual(await visible(owner), [asset]);
  assert.deepEqual(await visible(unknown), []);
}
assert.deepEqual(await snapshot(), original);
assert.deepEqual((await db.query(read, [owner])).rows[0].paths, ['Test/A']);
await assert.rejects(db.exec("update asset set visibility='archive'"));
await db.exec('begin');
await db.query("SELECT set_config('immich_private.unlock_owner',$1,true)", [owner]);
await db.exec('update asset set visibility=\'timeline\' where "livePhotoVideoId" is not null');
assert.equal(await count("asset where visibility='hidden'"), 1);
await db.exec('commit');
assert.equal(await count('immich_private_collection'), 1);
await db.exec('DELETE FROM immich_private_collection');
assert.equal(await count('memory_asset'),1);
assert.equal(await count('person p join asset_face f on f.id=p."faceAssetId"'),1);
await db.exec(`ALTER TABLE asset ADD COLUMN type text, ADD COLUMN "isOffline" boolean default false;
ALTER TABLE person ADD COLUMN "ownerId" uuid, ADD COLUMN "personGroupId" uuid;
ALTER TABLE asset_face ADD COLUMN "personGroupId" uuid, ADD COLUMN "deletedAt" timestamp, ADD COLUMN "isVisible" boolean;
CREATE TABLE asset_file ("assetId" uuid,type text);
`);
await db.exec(fs.readFileSync('private-albums-check.sql','utf8'));
assert.deepEqual(await snapshot(), original);
await db.exec(revert);
await db.exec(rollback);
await db.exec(down);
await db.close();
console.log('OK');
