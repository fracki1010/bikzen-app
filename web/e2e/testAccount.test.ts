import { describe, expect, it } from 'vitest';
import { assertTestAccount } from './testAccount';

const token = (claims: object) => `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

describe('assertTestAccount', () => {
  it('stops in the real shop', () => {
    expect(() => assertTestAccount(token({ tenantId: 'bikzen' }))).toThrow(/real shop/);
  });

  it('allows another shop', () => {
    expect(() => assertTestAccount(token({ tenantId: 'bikzen-pruebas' }))).not.toThrow();
  });

  it.each([
    ['no token', undefined],
    ['a malformed token', 'abc'],
    ['a token without shop', token({ role: 'admin' })],
    ['a token with an empty shop', token({ tenantId: '' })],
  ])('stops with %s', (_name, value) => {
    expect(() => assertTestAccount(value)).toThrow(/Could not tell/);
  });
});
