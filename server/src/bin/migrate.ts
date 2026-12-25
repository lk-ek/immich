import { Kysely } from 'kysely';
import { DatabaseLock } from 'src/enum.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { DatabaseRepository } from 'src/repositories/database.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { DB } from 'src/schema/index.js';
import { getKyselyConfig } from 'src/utils/database.js';

const config = new ConfigRepository();
const db = new Kysely<DB>(
  getKyselyConfig({
    connectionType: 'url',
    url: process.env.DB_URL || 'postgres://postgres:postgres@localhost:5432/immich',
  }),
);
const repository = new DatabaseRepository(db, LoggingRepository.create(), config);

try {
  await repository.withLock(DatabaseLock.Migrations, () => repository.runMigrations(false));
} finally {
  await db.destroy();
}
