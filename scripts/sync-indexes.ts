/**
 * CLI runner to synchronize all 30 Mongoose schema indexes against MongoDB Atlas.
 * Usage: node --experimental-strip-types scripts/sync-indexes.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectToDatabase } from '../src/lib/database/mongoose.ts';
import { getMongooseModel } from '../src/models/index.ts';
import { COLLECTION_NAMES } from '../src/types/domain.ts';

function loadEnvLocal(): void {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvLocal();
  await connectToDatabase();

  const synced: string[] = [];
  for (const name of COLLECTION_NAMES) {
    const Model = getMongooseModel(name);
    await Model.createIndexes();
    synced.push(name);
  }

  console.log(
    JSON.stringify(
      {
        collectionsSynced: synced.length,
        collections: synced,
      },
      null,
      2,
    ),
  );
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Index sync failed:', err);
  process.exit(1);
});
