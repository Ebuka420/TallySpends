# Insights intelligence

The existing Insights screen retains its summary, week/month/custom filters,
sparkline, intensity map, largest expense and expandable category cards. New
narratives reuse the existing theme tokens and sit between/after those sections.

## Data and architecture

- `summary.ts` normalises recorded activity and aggregates integer kobo. The
  existing summary and spending-question consumers share these calculations.
- `intelligence.ts` produces deterministic observations, evidence, explicit
  estimates, suggestions and prioritised previews from that summary.
- Home's existing `HomeCarousel` consumes these previews through
  `banking/dashboard.ts`. There is no new carousel or data-fetching service.
- `navigation.ts` preserves account, dates, section and observation identity.
  Insights scrolls to the requested section and expands a requested category.
  If the observation no longer exists, the page explains that records changed.
- `delivery.ts` selects significant observations. `useInsightNotifications.ts`
  subscribes to existing user-scoped repositories through the root notification
  hook. It performs no extra requests and runs only after unlock with a ready
  transaction feed, loaded preferences, Insights enabled, and private mode off.

No external AI service, new dependency, paid API or infrastructure was added.
Source records remain in the app. Narratives do not establish causes, savings,
creditworthiness or a financial-health score.

## Calculation rules

Amounts require valid positive whole kobo. Invalid calendar dates, future records,
foreign-currency records, unsupported transaction types, duplicates within an
account, non-final statuses, explicitly identified transfers and reversals are
excluded. Overflow suppresses totals. Date-only records follow the local calendar;
timestamps follow the existing device-local date convention. Account-specific
data is never substituted with the unscoped feed.

The comparison is the immediately preceding **equal number of calendar days**,
labelled with its dates; it is not described as last month. A trend needs a range
of at least 7 days and expenses on at least 3 distinct days in each window.
Wallet activity is capped at 50 records by the existing endpoint, so wallet
historical comparisons are withheld. Separate bank and wallet feeds are not
merged. Provider records lacking internal-transfer relationships cannot be
matched by guessing from names or amounts; recorded credits/debits can therefore
include unidentified money movement.

Behaviour rules require multiple observations. Weekend comparisons use spending
per calendar day (at least 14 days, 3 expenses per group, 2 active weekend days,
3 active weekdays). Small purchases mean at most ₦1,000, with at least 5 such
expenses comprising at least a third of expenses. Unmarked recurring expenses
need at least 3 regular payments within 10% of each other's amounts; the copy
labels them as possible repetition. Explicit recurring flags are distinguished
from that inference.

Budget observations use the server's current budget period, allocation, spending
and remaining amount, independently of the activity filter. No bank-only budget
is invented. Overall budget previews are labelled and route to overall Insights.
80% is the near-limit threshold, 100% the limit. Pace estimates require at least
7 elapsed days and state the calculation and uncertainty. The existing API
provides no historical budget snapshots, so consistent historical underspending
is not claimed. Budget suggestions never move money or alter allocations.

## Notifications

Generated observations are delivered to the existing **in-app inbox**, at most
one per 24 hours and once per signal/direction/threshold per calendar month.
Spending/category alerts need a change of at least 20% and ₦1,000. Budget alerts
use actual configured thresholds. Estimates never produce alerts. Delivery
receipts are stored with the existing owner-scoped inbox and survive clearing
the visible list. Legacy inbox arrays migrate on the next write; the same account
deletion cleanup key continues to cover both notifications and receipts.

This does not enable device notifications, change OS permission/channel settings,
or create a background push scheduler. Existing remote pushes can open the same
section after the normal owner check with this data payload:

```json
{
  "ownerScope": "<recipient's existing owner scope>",
  "route": "/insights",
  "section": "categories",
  "insightId": "category:Food",
  "startDate": "2026-11-01",
  "endDate": "2026-11-15"
}
```

An optional validated `accountId` scopes bank/wallet observations. External URLs,
invalid sections/dates and mismatched owners are rejected or safely ignored.
Bank transaction detail availability still depends on the existing backend
contract; missing bank records display the existing unavailable state.

## Verification

Run `npm.cmd run typecheck` on Windows and:

```powershell
$env:EXPO_PUBLIC_API_URL = 'https://tallyspendapi-staging.up.railway.app'
node --test src/insights/*.test.cjs src/banking/dashboard.test.cjs src/notifications/*.test.cjs
```

The existing notification API tests require the approved host setting; their HTTP
requests and native storage are mocked, so these tests do not contact that host.

Tests cover kobo precision, filtering, period boundaries, evidence thresholds,
category disappearance, budget forecasts, notification persistence/races, legacy
inbox migration, account isolation and destination validation. Native device
layout and OS push delivery require a signed-in development build.
