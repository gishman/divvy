import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseSslOptions } from '../src/config.js';

test('disables database SSL only for local URLs outside production', () => {
  assert.equal(databaseSslOptions('postgres://localhost:5432/divvy', false), undefined);
  assert.equal(databaseSslOptions('postgres://127.0.0.1:5432/divvy', false), undefined);
});

test('verifies remote and production TLS certificates by default', () => {
  assert.deepEqual(databaseSslOptions('postgres://db.example.com:5432/divvy', false, false), {
    rejectUnauthorized: false,
  });
  assert.deepEqual(databaseSslOptions('postgres://db.example.com:5432/divvy', true), {
    rejectUnauthorized: true,
  });
});

test('verifies TLS when strict mode is enabled', () => {
  assert.deepEqual(databaseSslOptions('postgres://db.example.com:5432/divvy', true, true), {
    rejectUnauthorized: true,
  });
});
