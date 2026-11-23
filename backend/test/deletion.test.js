import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArchivePatch,
  buildRestorePatch,
  buildTrashPatch,
  collectDescendantIds,
  DELETE_REASON,
  isCascadeRecord,
} from '../src/utils/deletion.js';

test('trash, archive and restore patches preserve soft-delete semantics', () => {
  const at = new Date('2026-11-23T00:00:00.000Z');
  assert.deepEqual(buildTrashPatch({ reason: DELETE_REASON.ACCOUNT, at }), {
    isDeleted: true,
    deletedAt: at,
    deletedReason: 'account',
    archivedAt: null,
  });
  assert.deepEqual(buildArchivePatch({ reason: DELETE_REASON.PARENT, at }), {
    isDeleted: true,
    deletedAt: at,
    deletedReason: 'parent',
    archivedAt: at,
  });
  assert.deepEqual(buildRestorePatch(), {
    isDeleted: false,
    deletedAt: null,
    deletedReason: null,
    archivedAt: null,
  });
});

test('isCascadeRecord only accepts active trash records with the expected reason', () => {
  assert.equal(isCascadeRecord({ isDeleted: true, deletedReason: 'parent' }, DELETE_REASON.PARENT), true);
  assert.equal(isCascadeRecord({ isDeleted: true, deletedReason: 'manual' }, DELETE_REASON.PARENT), false);
  assert.equal(isCascadeRecord({ isDeleted: true, deletedReason: 'parent', archivedAt: new Date() }, DELETE_REASON.PARENT), false);
  assert.equal(isCascadeRecord(null, DELETE_REASON.PARENT), false);
});

test('collectDescendantIds walks nested subtrees without following cycles', () => {
  const records = [
    { _id: 'root', parentTaskId: null },
    { _id: 'child-a', parentTaskId: 'root' },
    { _id: 'child-b', parentTaskId: 'root' },
    { _id: 'grandchild', parentTaskId: 'child-a' },
    { _id: 'orphan', parentTaskId: 'missing' },
    { _id: 'root', parentTaskId: 'grandchild' },
  ];

  assert.deepEqual(collectDescendantIds(records, 'root'), ['child-a', 'child-b', 'grandchild']);
  assert.deepEqual(collectDescendantIds(records, 'unknown-root'), []);
});
