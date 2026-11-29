import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import pg from 'pg';
import { hashPassword, sessionCookie, startSession } from '../apps/api/dist/auth.js';
import { testDatabaseUrl } from './fixtures.mjs';

export async function createBrowserAccount(name = 'Meine Bibliothek') {
  const account = { login: 'fixture-browser-' + randomUUID(), password: 'synthetic-browser-password' };
  const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(`WITH person AS (
      INSERT INTO users (login, password_hash) VALUES ($1, $2) RETURNING id
    ), library AS (
      INSERT INTO libraries (name) VALUES ($3) RETURNING id
    )
    INSERT INTO memberships (user_id, library_id, role)
    SELECT person.id, library.id, 'owner' FROM person, library`,
    [account.login, await hashPassword(account.password), name]);
  } finally {
    await pool.end();
  }
  return account;
}

export function expectStoryCatalog(page) {
  return expect(page.getByRole('main').getByRole('heading', { name: 'Alle Märchen', exact: true })).toBeVisible();
}

export async function submitSignIn(page, status = 204) {
  const [response] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/session'
      && response.request().method() === 'POST'),
    page.getByRole('button', { name: 'Anmelden', exact: true }).click(),
  ]);
  expect(response.status()).toBe(status);
}


export async function createBrowserSession(baseURL) {
  const account = await createBrowserAccount();
  const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
  try {
    const token = await startSession(pool, account.login, account.password, 'fixture account exists');
    if (!token) throw new Error('Testkonto konnte keine Sitzung erstellen');
    const [name, value] = sessionCookie(token, false).split(';', 1)[0].split('=');
    return { name, value, url: baseURL, httpOnly: true, sameSite: 'Strict' };
  } finally {
    await pool.end();
  }
}
