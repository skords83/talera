import { createApp } from './app.js';
import { migrate, openDatabase } from './database.js';

const pool = openDatabase();
pool.on('error', () => process.stderr.write('Inaktive Datenbankverbindung unterbrochen\n'));

try {
  await migrate(pool);
  const app = await createApp(pool, process.env.APP_ORIGIN ?? 'http://localhost:8080', true, process.env.TRUSTED_PROXY_IP, {
    enabled: process.env.MCP_ENABLED === 'true',
    redirects: process.env.MCP_REDIRECT_URIS?.split(',').map(value => value.trim()).filter(Boolean),
    fileOrigins: process.env.MCP_FILE_ORIGINS?.split(',').map(value => value.trim()).filter(Boolean),
  });
  await app.listen({ host: process.env.BIND_HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 8080) });
  const stop = async () => {
    await app.close();
    await pool.end();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
} catch {
  process.stderr.write('Talera konnte nicht starten. Datenbank, Migrationen und Konfiguration prüfen.\n');
  await pool.end();
  process.exitCode = 1;
}
