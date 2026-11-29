export const owner = { login: 'fixture-owner', password: 'synthetic-owner-password' };

export function testDatabaseUrl() {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString || !new URL(connectionString).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL muss auf eine separate Datenbank mit der Endung _test zeigen');
  }
  return connectionString;
}

export const fixturePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWNY2pmwtDOBAUIBACyqBjko3e9/AAAAAElFTkSuQmCC', 'base64',
);
