import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSharedResource } from '../shared-resource';

test('a row owned by another organization is shared', () => {
  assert.equal(isSharedResource({ owner_principal_id: 1 }, 15), true);
});

test('a row owned by the current organization is not shared', () => {
  assert.equal(isSharedResource({ owner_principal_id: 15 }, 15), false);
});

test('nothing is shared without a current organization', () => {
  assert.equal(isSharedResource({ owner_principal_id: 1 }, null), false);
  assert.equal(isSharedResource({ owner_principal_id: 1 }, undefined), false);
});

test('a row without an owner is not shared', () => {
  assert.equal(isSharedResource({}, 15), false);
  assert.equal(isSharedResource(undefined, 15), false);
});
