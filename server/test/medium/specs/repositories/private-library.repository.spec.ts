import { Kysely } from 'kysely';
import { AssetType, AssetVisibility } from 'src/enum.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { DB } from 'src/schema/index.js';
import { BaseService } from 'src/services/base.service.js';
import { searchAssetBuilderLegacy } from 'src/utils/database.js';
import { AuthFactory } from 'test/factories/auth.factory.js';
import { newMediumService } from 'test/medium.factory.js';
import { getKyselyDB } from 'test/utils.js';

let database: Kysely<DB>;

beforeAll(async () => {
  database = await getKyselyDB();
});

it('isolates private assets across timeline, search, Explore, private albums and duplicate detection', async () => {
  const { ctx } = newMediumService(BaseService, { database, real: [], mock: [LoggingRepository] });
  const repo = ctx.get(AssetRepository);
  const { user: owner } = await ctx.newUser();
  const { user: other } = await ctx.newUser();
  const auth = AuthFactory.create({ id: owner.id });
  const image = (ownerId: string) => ctx.newAsset({ ownerId, type: AssetType.Image, visibility: AssetVisibility.Timeline });
  const { asset: visible } = await image(owner.id);
  const { asset: mine } = await image(owner.id);
  const { asset: theirs } = await image(other.id);
  await database.updateTable('asset').set({ visibility: AssetVisibility.Locked })
    .where('id', 'in', [mine.id, theirs.id]).execute();

  const filter = { visibility: AssetVisibility.Timeline, userIds: [owner.id, other.id] };
  const search = async (includeLocked: boolean) => {
    const rows = await searchAssetBuilderLegacy(database, { ...filter, viewingUserId: owner.id, includeLocked })
      .select('asset.id').execute();
    return rows.map(({ id }) => id).sort();
  };
  expect(await search(false)).toEqual([visible.id]);
  expect(await search(true)).toEqual([visible.id, mine.id].sort());
  const count = async (privateOwner?: string) =>
    (await repo.getTimeBuckets({ ...filter, privateOwner }, auth)).reduce((sum, row) => sum + Number(row.count), 0);
  expect(await count()).toBe(1);
  expect(await count(owner.id)).toBe(2);
  for (const asset of [visible, mine, theirs]) {
    await ctx.newExif({ assetId: asset.id, city: 'Private test city' });
  }
  const cities = (minAssetsPerField: number) =>
    repo.getAssetIdByCity(owner.id, { maxFields: 12, minAssetsPerField });
  expect((await cities(1)).items).toMatchObject([{ data: visible.id }]);
  expect((await cities(2)).items).toEqual([]);
  const recent = await repo.getRecentlyCreatedAssetIds(owner.id, 12);
  expect(recent.items.map(({ data }) => data)).toEqual([visible.id]);
  expect(await repo.editPrivateAlbums(owner.id, [mine.id, theirs.id], 'Test/A', false)).toBe(false);
  expect(await repo.privateAlbums(owner.id)).toMatchObject([{ id: mine.id, paths: [] }]);
  expect(await repo.editPrivateAlbums(owner.id, [mine.id], 'Test/A', false)).toBe(true);
  expect(await repo.privateAlbums(owner.id)).toMatchObject([{ id: mine.id, paths: ['Test/A'] }]);
  expect(await repo.privateAlbums(other.id)).toMatchObject([{ id: theirs.id, paths: [] }]);
  expect(await repo.getByChecksums(owner.id, [mine.checksum, theirs.checksum])).toMatchObject([{ id: mine.id }]);
});
