import { text } from 'node:stream/consumers';
import { credentials } from '@talera/domain';
import { createOwner } from './auth.js';
import { migrate, openDatabase } from './database.js';

try {
  const input = credentials.parse({
    login: process.argv[2],
    password: (await text(process.stdin)).replace(/\r?\n$/, ''),
  });
  const pool = openDatabase();
  try {
    await migrate(pool);
    if (!await createOwner(pool, input.login, input.password)) {
      process.stderr.write('Ein Konto ist bereits eingerichtet.\n');
      process.exitCode = 1;
    } else {
      process.stdout.write('Konto und Bibliothek wurden eingerichtet.\n');
    }
  } finally {
    await pool.end();
  }
} catch {
  process.stderr.write('Einrichtung fehlgeschlagen. Datenbank, Benutzernamen und Passwort prüfen.\n');
  process.exitCode = 1;
}
