import 'dotenv/config';
import { getDb } from './client.ts';
import { runMigrations } from './migrations.ts';

function main() {
  const db = getDb();
  runMigrations(db);
  console.log('QuickPay SQLite migrations completed cleanly.');
}

main();
