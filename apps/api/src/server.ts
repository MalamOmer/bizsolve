import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate, openDb } from './db.js';
import { seedDemo } from './demo.js';

const db = await openDb(config);
await migrate(db);
const app = await buildApp({ db, jwtSecret: config.jwtSecret, corsOrigin: config.corsOrigin, adminKey: config.adminKey, cronSecret: config.cronSecret, storage: config.storage, logger: true });
if (config.seedDemo) await seedDemo(app, db);
await app.listen({ port: config.port, host: config.host });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.close();
    await db.close();
    process.exit(0);
  });
}
