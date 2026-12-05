const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dateKey, parseDateKey, changeDatePart, updateDateRange, analyticsDateSelection } = require('./selection.ts');

test('date links preserve calendar days and reject invalid ranges of date parts', () => {
  for (const value of ['2024-02-29', '2025-12-31', '2026-01-01']) {
    assert.equal(dateKey(parseDateKey(value)), value);
  }
  for (const value of ['2025-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-01-00', '', undefined, ['2026-01-01']]) {
    assert.equal(parseDateKey(value), null);
  }
});

test('scrolling month or year clamps the day without rolling into the next month', () => {
  assert.equal(dateKey(changeDatePart(parseDateKey('2024-01-31'), 'month', 1)), '2024-02-29');
  assert.equal(dateKey(changeDatePart(parseDateKey('2024-02-29'), 'year', 2025)), '2025-02-28');
  assert.equal(dateKey(changeDatePart(parseDateKey('2026-03-31'), 'month', 3)), '2026-04-30');
});

test('changing either range endpoint keeps an ordered, inclusive range', () => {
  const start = parseDateKey('2026-03-01'), end = parseDateKey('2026-03-31');
  let range = updateDateRange(start, end, 'start', parseDateKey('2026-04-05'));
  assert.equal(dateKey(range.start), '2026-04-05'); assert.equal(dateKey(range.end), '2026-04-05');
  range = updateDateRange(start, end, 'end', parseDateKey('2026-02-10'));
  assert.equal(dateKey(range.start), '2026-02-10'); assert.equal(dateKey(range.end), '2026-02-10');
  range = updateDateRange(start, end, 'start', parseDateKey('2026-03-15'));
  assert.equal(dateKey(range.start), '2026-03-15'); assert.equal(dateKey(range.end), '2026-03-31');
});

test('analytics retains the selected year and date when changing reporting intervals', () => {
  const date = parseDateKey('2024-02-29');
  assert.equal(analyticsDateSelection(date, 'monthly').anchorDate, '2024-02-01T12:00:00Z');
  assert.equal(analyticsDateSelection(date, 'yearly').anchorDate, '2024-01-01T12:00:00Z');
  assert.equal(analyticsDateSelection(date, 'weekly').anchorDate, '2024-02-29T12:00:00Z');
  assert.match(analyticsDateSelection(date, 'monthly').label, /2024/);
  assert.equal(dateKey(date), '2024-02-29', 'Choosing an interval does not mutate the selected date');
});
