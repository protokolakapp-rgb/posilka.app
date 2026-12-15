// Kontrola IČO (src/lib/ico.ts) – stejné případy jako supabase/tests/sql/test48.sql
import assert from 'node:assert/strict';
import { icoValid } from '../src/lib/ico.ts';

assert.equal(icoValid('27074358'), true);
assert.equal(icoValid('2707 4358'), true);      // mezery nevadí
assert.equal(icoValid('27074359'), false);      // špatná kontrolní číslice
assert.equal(icoValid('2707435'), false);       // krátké
assert.equal(icoValid('00000001'), true);       // zbytek 0 → kontrolní 1
assert.equal(icoValid('10000020'), true);       // zbytek 1 → kontrolní 0
assert.equal(icoValid('10000021'), false);
assert.equal(icoValid('abcdefgh'), false);
console.log('ico: OK');
