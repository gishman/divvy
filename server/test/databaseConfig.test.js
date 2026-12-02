import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseSslOptions } from '../src/config.js';

test('disables database SSL only for local URLs outside production', () => {
  assert.equal(databaseSslOptions('postgres://localhost:5432/divvy', false), undefined);
  assert.equal(databaseSslOptions('postgres://127.0.0.1:5432/divvy', false), undefined);
});

test('verifies TLS for remote database URLs and production', () => {
  assert.deepEqual(databaseSslOptions('postgres://db.example.com:5432/divvy', false), {
    rejectUnauthorized: true,
  });
  assert.deepEqual(databaseSslOptions('postgres://localhost:5432/divvy', true), {
    rejectUnauthorized: true,
  });
});
