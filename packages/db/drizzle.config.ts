import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'drizzle-kit';

if (!process.env.DATABASE_URL) {
  const rootEnv = path.resolve(process.cwd(), '../../.env');
  if (fs.existsSync(rootEnv)) {
    process.loadEnvFile(rootEnv);
  }
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './src/migrations',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://resolveai:resolveai_dev_password@localhost:5432/resolveai',
  },
});
