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

export function samplePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
    return offset;
  });
  return Buffer.from(body + 'xref\n0 4\n0000000000 65535 f \n'
    + offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')
    + 'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n' + body.length + '\n%%EOF\n');
}
