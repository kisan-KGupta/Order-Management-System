import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const rootEnvPath = path.resolve(currentDir, '../../../.env');

// Load root .env once; existing process.env variables (e.g. Vitest or CI) are preserved.
dotenv.config({ path: rootEnvPath });
