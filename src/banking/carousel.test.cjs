const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require('../testStorage.cjs');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { carouselMetrics, cardIndexAtOffset, retainedSelection, OVERVIEW_ID, WALLET_SELECTION_KEY, bankSelectionKey, carouselAccounts, carouselRenderCards } = require('./carousel.ts');
const { decodeBankAccounts } = require('./backend.ts');

for (const screen of [320, 375, 390, 430, 768]) {
  const { width, stride, inset, trailingInset } = carouselMetrics(screen);
  assert.equal(width, screen * 0.91, 'Cards keep the same inset size for every count');
  assert.equal(inset, (screen - width) / 2); assert.equal(trailingInset, inset);
  for (const count of [1, 2, 3, 8]) {
    const contentWidth = inset + count * width + (count - 1) * 10 + trailingInset;
    const maximumOffset = Math.max(0, contentWidth - screen);
    assert.ok(Math.abs(maximumOffset - (count - 1) * stride) < 0.00001, 'The last card must reach the same aligned position as the first');
    for (let index = 0; index < count; index++) assert.equal(cardIndexAtOffset(index * stride, stride, count), index, 'Every card is reachable moving forward');
    for (let index = count - 1; index >= 0; index--) assert.equal(cardIndexAtOffset(index * stride, stride, count), index, 'Every card is reachable moving backward');
    assert.equal(cardIndexAtOffset(-50, stride, count), 0, 'Overscroll cannot select a negative index');
    assert.equal(cardIndexAtOffset(maximumOffset + screen, stride, count), count - 1);
  }
  assert.equal(cardIndexAtOffset(stride * 0.49, stride, 3), 0);
  assert.equal(cardIndexAtOffset(stride * 0.51, stride, 3), 1);
}
assert.equal(cardIndexAtOffset(NaN, 365, 2), 0);
assert.equal(cardIndexAtOffset(100, 365, 0), 0);
assert.equal(cardIndexAtOffset(100, 0, 2), 0);
const accounts = [{ id: 'account-a' }, { id: 'account-b' }];
assert.equal(retainedSelection(bankSelectionKey('account-b'), accounts.reverse()), bankSelectionKey('account-b'));
assert.equal(retainedSelection(bankSelectionKey('account-b'), [{ id: 'account-a' }]), WALLET_SELECTION_KEY);
assert.equal(retainedSelection(WALLET_SELECTION_KEY, []), WALLET_SELECTION_KEY);
assert.deepEqual(carouselAccounts([]), [{ id: OVERVIEW_ID, selectionKey: WALLET_SELECTION_KEY }], 'The wallet stays reachable before any balance or linked accounts have loaded');
const unavailable = carouselAccounts([{ id: 'unavailable', bankName: 'Test Bank', status: 'Linked' }]);
assert.equal(unavailable.length, 2, 'An unavailable balance must not hide either account');
assert.equal(unavailable[1].account.availableBalance, undefined, 'Missing balances are never replaced with zero');
const collision = carouselAccounts([{ id: OVERVIEW_ID, bankName: 'Bank with reserved-looking identifier' }]);
assert.equal(collision[0].selectionKey, WALLET_SELECTION_KEY);
assert.equal(collision[1].id, OVERVIEW_ID, 'The backend account ID remains unchanged');
assert.equal(collision[1].selectionKey, bankSelectionKey(OVERVIEW_ID));
assert.notEqual(collision[0].selectionKey, collision[1].selectionKey);
const rendered = carouselRenderCards(carouselAccounts([{ id: '11' }, { id: '12' }]));
assert.equal(rendered.length, 5);
assert.equal(new Set(rendered.map(card => card.key)).size, rendered.length, 'Sentinels and actual cards have distinct render identities');
assert.equal(carouselAccounts([{ id: '11' }, { id: '12' }]).length, 3, 'Pagination uses logical accounts, not sentinel copies');
const record = { id: 1, name: 'Test Bank', type: 'Bank', currency: 'NGN', status: 'Linked', lastSyncedAt: null, balance: 0 };
const parsed = decodeBankAccounts([record, { ...record, id: 2, balance: null }, { ...record, id: 3, status: 'Disconnected', balance: 100 }]);
assert.equal(parsed[0].availableBalance, 0);
assert.equal(parsed[1].availableBalance, undefined);
assert.equal(parsed[2].availableBalance, undefined);
assert.equal(parsed[1].transactions, undefined);
console.log('Dashboard checks passed: all cards reachable in both directions, first/last alignment, consistent inset cards, selection retention and backend-only balances.');

const { circularCardIndex } = require('./carousel.ts');
assert.equal(circularCardIndex(-1, 3), 2);
assert.equal(circularCardIndex(3, 3), 0);
assert.equal(circularCardIndex(0, 1), 0);
assert.equal(circularCardIndex(1, 0), 0);
