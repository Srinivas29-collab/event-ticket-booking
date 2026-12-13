import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db/index.js';

/** Creates an isolated temporary SQLite database; never touches real data. */
export function createTestDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tickets-test-'));
  const dbPath = path.join(dir, 'test.db');
  const db = openDb(dbPath);
  return {
    db,
    path: dbPath,
    cleanup() {
      try { db.close(); } catch { /* already closed */ }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
