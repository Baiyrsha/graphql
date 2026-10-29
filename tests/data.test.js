import assert from 'node:assert/strict';
import test from 'node:test';

import {
  estimateLevel,
  getAuditTotals,
  getCumulativeXp,
  getLatestResults,
  getPassFailStats,
  getProjectName,
  getTotalXp,
  getXpByProject,
  pluralize,
} from '../js/data.js';

const transactions = [
  {
    type: 'xp',
    amount: 1000,
    createdAt: '2026-02-01T10:00:00Z',
    path: '/campus/div-01/project-a',
    object: { id: 1, name: '0' },
  },
  {
    type: 'xp',
    amount: 500,
    createdAt: '2026-01-01T10:00:00Z',
    path: '/campus/div-01/project-b',
    object: { id: 2, name: 'Project B' },
  },
  { type: 'xp', amount: -100, createdAt: '2026-03-01T10:00:00Z', path: '/campus/div-01/refund' },
  { type: 'up', amount: 12, createdAt: '2026-03-02T10:00:00Z' },
  { type: 'down', amount: 4, createdAt: '2026-03-03T10:00:00Z' },
];

test('getTotalXp суммирует только XP-транзакции', () => {
  assert.equal(getTotalXp(transactions), 1400);
  assert.equal(getTotalXp([]), 0);
});

test('getCumulativeXp сортирует по дате и накапливает сумму', () => {
  const result = getCumulativeXp(transactions);

  assert.deepEqual(
    result.map((point) => point.total),
    [500, 1500, 1400],
  );
  assert.equal(result[0].name, 'Project B');
  assert.equal(result[1].name, 'project-a');
});

test('getXpByProject группирует XP и отбрасывает неположительные суммы', () => {
  const result = getXpByProject(transactions);

  assert.deepEqual(result, [
    { name: 'project-a', amount: 1000 },
    { name: 'Project B', amount: 500 },
  ]);
});

test('getProjectName использует path, если object.name — число', () => {
  assert.equal(getProjectName(transactions[0]), 'project-a');
  assert.equal(getProjectName(transactions[1]), 'Project B');
  assert.equal(getProjectName({ path: '/a/b/exercise' }), 'exercise');
});

test('getLatestResults оставляет только последнюю попытку объекта', () => {
  const results = [
    { object: { id: 1 }, path: '/a', grade: 1 },
    { object: { id: 1 }, path: '/a', grade: 0 },
    { object: { id: 2 }, path: '/b', grade: 0 },
  ];

  const latest = getLatestResults(results);

  assert.equal(latest.length, 2);
  assert.equal(latest[0].grade, 1);
  assert.equal(latest[1].object.id, 2);
});

test('getPassFailStats считает pass/fail и процент', () => {
  const stats = getPassFailStats([
    { object: { id: 1 }, grade: 1 },
    { object: { id: 2 }, grade: 0 },
    { object: { id: 2 }, grade: 1 },
    { object: { id: 3 }, grade: 2 },
  ]);

  assert.deepEqual(stats, { pass: 2, fail: 1, total: 3, passRate: (2 / 3) * 100 });
});

test('getAuditTotals считает ratio и безопасно обрабатывает ноль', () => {
  assert.deepEqual(getAuditTotals(transactions), {
    given: 12,
    received: 4,
    total: 16,
    ratio: 3,
  });

  assert.equal(getAuditTotals([{ type: 'up', amount: 5 }]).ratio, null);
});

test('estimateLevel использует формулу sqrt(XP / 1000)', () => {
  assert.equal(estimateLevel(0), 0);
  assert.equal(estimateLevel(999), 0);
  assert.equal(estimateLevel(1000), 1);
  assert.equal(estimateLevel(4000), 2);
  assert.equal(estimateLevel(9000), 3);
});

test('pluralize выбирает правильную форму', () => {
  assert.equal(pluralize(1, 'проект', 'проекта', 'проектов'), 'проект');
  assert.equal(pluralize(2, 'проект', 'проекта', 'проектов'), 'проекта');
  assert.equal(pluralize(5, 'проект', 'проекта', 'проектов'), 'проектов');
  assert.equal(pluralize(21, 'проект', 'проекта', 'проектов'), 'проект');
  assert.equal(pluralize(11, 'проект', 'проекта', 'проектов'), 'проектов');
});
