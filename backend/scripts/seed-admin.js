import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/index.js';
import { seedAdmin } from '../src/db/seedAdmin.js';

const config = loadConfig();
const db = openDb(config.dbPath);
try {
  const r = seedAdmin(db, process.env, config);
  console.log(r.created ? `Admin created: ${r.email}` : `User ${r.email} already exists; nothing changed.`);
} catch (e) {
  console.error(`Seed failed: ${e.message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
