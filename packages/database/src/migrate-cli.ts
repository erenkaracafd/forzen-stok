import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppDatabase } from './index.js';

const defaultPath = fileURLToPath(new URL('../../../data/peder-stok.db', import.meta.url));
const path = process.env.DATABASE_PATH ? resolve(process.env.DATABASE_PATH) : defaultPath;
const database = new AppDatabase(path);
const applied = database.migrate();
database.close();

console.log(applied.length > 0 ? `Applied migrations: ${applied.join(', ')}` : 'Database is already up to date.');
