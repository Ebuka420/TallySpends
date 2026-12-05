const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextScheduleDate, savingsTotal, savingsEndDate, validSchedule } = require('./schedule.ts');

test('monthly planning keeps the selected day across short months and leap years', () => {
  assert.equal(nextScheduleDate('monthly', 31, new Date(2026, 3, 1)), '2026-05-31');
  assert.equal(nextScheduleDate('monthly', 29, new Date(2028, 1, 1)), '2028-02-29');
  assert.equal(nextScheduleDate('monthly', 29, new Date(2027, 1, 1)), '2027-03-29');
});
test('weekday planning includes today and advances to the next matching weekday', () => {
  assert.equal(nextScheduleDate('weekly', 6, new Date(2026, 11, 5)), '2026-12-05');
  assert.equal(nextScheduleDate('biweekly', 1, new Date(2026, 11, 5)), '2026-12-07');
  assert.throws(() => nextScheduleDate('weekly', 7), /weekday/);
});
test('savings duration calculates exact kobo totals and clamps completion dates', () => {
  assert.equal(savingsTotal(580800, 12), 6969600);
  assert.equal(savingsTotal(101, 3), 303);
  assert.equal(savingsEndDate('2027-01-31', 1), '2027-02-28');
  assert.equal(savingsEndDate('2028-01-31', 1), '2028-02-29');
  assert.throws(() => savingsTotal(Number.MAX_SAFE_INTEGER, 120));
  assert.throws(() => savingsTotal(100, 0));
});
test('saved schedules reject malformed values instead of displaying invalid dates or amounts', () => {
  assert.equal(validSchedule({ kind: 'rhythm', frequency: 'monthly', startDate: '2026-02-30' }), false);
  assert.equal(validSchedule({ kind: 'rhythm', frequency: '__proto__', startDate: '2026-02-20' }), false);
  assert.equal(validSchedule({ kind: 'savings', months: 12, monthlyAmount: 580800, startDate: '2026-12-05' }), true);
  assert.equal(validSchedule({ kind: 'savings', months: 121, monthlyAmount: 100, startDate: '2026-12-05' }), false);
});
