import test from 'node:test';
import assert from 'node:assert/strict';
import { sortTasks } from '../src/lib/sortTasks.js';

const sampleTasks = [
  { title: 'Zeta', createdAt: '2026-10-08T12:00:00.000Z', important: false },
  { title: 'Alpha', createdAt: '2026-10-10T12:00:00.000Z', important: true },
  { title: 'Beta', createdAt: '2026-10-09T12:00:00.000Z', important: false },
];

test('sorts recent tasks first by default without mutating input', () => {
  const sorted = sortTasks(sampleTasks);
  assert.deepEqual(sorted.map(({ title }) => title), ['Alpha', 'Beta', 'Zeta']);
  assert.equal(sampleTasks[0].title, 'Zeta');
});

test('sorts title and importance in the requested direction', () => {
  assert.deepEqual(sortTasks(sampleTasks, { sortBy: 'title', sortDirection: 'asc' }).map(({ title }) => title), ['Alpha', 'Beta', 'Zeta']);
  assert.deepEqual(sortTasks(sampleTasks, { sortBy: 'important', sortDirection: 'desc' }).map(({ title }) => title), ['Alpha', 'Zeta', 'Beta']);
});

test('sorts titles with natural numeric order and keeps deterministic ties', () => {
  const tasks = [
    { _id: 'b', title: 'Task 10', createdAt: '2026-10-08T12:00:00.000Z' },
    { _id: 'a', title: 'Task 2', createdAt: '2026-10-08T12:00:00.000Z' },
    { _id: 'c', title: 'Task 2', createdAt: '2026-10-08T12:00:00.000Z' },
  ];

  assert.deepEqual(sortTasks(tasks, { sortBy: 'title', sortDirection: 'asc' }).map(({ title }) => title), ['Task 2', 'Task 2', 'Task 10']);
  assert.deepEqual(sortTasks(tasks, { sortBy: 'title', sortDirection: 'asc' }).map(({ _id }) => _id), ['a', 'c', 'b']);
});

test('moves a reused task ahead of older tasks using its last-used time', () => {
  const tasks = [
    { title: 'Walk', createdAt: '2026-10-12T12:00:00.000Z', lastUsedAt: '2026-11-13T12:00:00.000Z' },
    { title: 'Read', createdAt: '2026-11-12T13:00:00.000Z', lastUsedAt: null },
  ];

  assert.deepEqual(sortTasks(tasks).map(({ title }) => title), ['Walk', 'Read']);
});