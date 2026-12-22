# KORU Ledger integration checklist (development only)

The production RiverWatch deployment must remain unchanged until these checks pass.
Do not add actual account data, sheet IDs, user UIDs, secrets or real transactions to this public repository.

## Authentication
Use the existing Firebase ID-token verification on the server. Ledger requests must require a validated captain role, not a client-provided role. Deny crew and anonymous access. Public Firebase client configuration is not an authorization boundary. Do not expand spreadsheet sharing to anonymous viewers.

## API
All replies require `ok: true, role: "captain"` for success. Existing identity, bundle, snapshot, and history actions must not change.

- ledgerRead: accounts [{accountId, accountName, alias, accountGroup, active}], assets [{ticker, assetGroup, expectedCAGR (decimal), priceKRW (number or null), active}], holdings [{accountId,ticker,quantity,avgPriceKRW}], engine {cagrPercent,reviewDate,aiTrend,nvdaDcYoY,aiUpdatedAt,nvdaUpdatedAt}. Prices are existing RiverWatch market data in KRW; unavailable prices remain null. Zero units must not be treated as an unknown market value.
- ledgerCommit: {sessionId,type,changes:[{accountId,ticker,beforeQty,beforeAvgKRW,afterQty,afterAvgKRW}]}; valid types REFUEL, EXTRA_REFUEL, DIVIDEND, CORRECTION. Use server-side finite-number, bounds, active-account, active-asset, uniqueness, and stale-before validation. Do not write to client-supplied ranges. Cost change = after quantity × after average minus before quantity × before average. Cost change is not verified cash contributed. Corrections must not produce pending refuel tags. Reject ambiguous reductions in refuel sessions. Session IDs must be idempotency keys with request hashes; matching replay returns original commit status, different payload with same ID is rejected. In case of failure, guarantee rollback or explicit recoverable journal state; never return successful commit until all ledger, legacy projection, and log writes are reconciled. Use script locking and validate concurrent legacy edits.
- Future engine/alias/asset management endpoints require the same captain-only and idempotency protections. Engine changes must preserve existing weighted formula and independent review dates. Adding/removing tickers requires validated dynamic legacy mapping and market data support; do not overwrite formulas or silently drop holdings.

## Rollout
1. Reconcile migrated records against the legacy source again immediately before activation, including zero positions.
2. Validate API on restricted staging sheet. Use fabricated values for write scenarios, not production balances. Test anonymous/crew denial, stale before values, serialization, duplicate retry, invalid numbers, network failure, simultaneous commit, correction, and dynamic instrument additions.
3. Confirm production source-of-truth transition and reconciliation. Preserve all existing formulas and automation. Validate snapshot event type mapping; queue consumption only after the next successful snapshot, exactly once, and never overwrite manually populated fields. If several pending refuel types exist, retain their separate audit trails and require explicit resolution rather than silently selecting a type.
4. Only deploy after access, data reconciliation, rollback, mobile split-screen, small width, theme, and both-language tests.
5. RiverWatch grouping: total default, independent captain-only subtotal and hatchling aggregated/individual views. Existing historical total log remains total; do not retrospectively fabricate per-account histories.

## Current state
- Production secure Apps Script deployment v8: ledgerRead and ledgerCommit, verified anonymous/spoofed-role denial, legacy auth handling retained. Existing Portfolio remains authoritative during transition; read reconciles all 5 accounts, 9 assets and 45 account/ticker mappings. Staging write, idempotent retry, stale data rejection, queue and restore verified.
- Snapshot trigger source now calls refuel tagging after successful snapshot with script lock. Staging verified manual C-field preservation, one-time tags and interrupted claim recovery. Do not run production snapshot manually just for testing.
- Additional config API (alias, ticker CAGR, review date, AI CAPEX trend and NVDA DC YoY) saved in script editor and passed staging write/restore, formula-preservation and auth-gate tests; not yet deployed as v9. Frontend controls are capability-gated.
- Mobile page source is on feature branch only; production main publish has user approval; signed-in owner preview verified: default fleet, captain, hatchling aggregate and all three individual holdings loaded; totals reconciled; engine gauge unchanged; Ledger account and zero-position chooser loaded, edit modal and client-only staged refuel verified and discarded. No real holdings written. Test found and corrected null-target card rendering. Production history/tag write tests were staging-only. Config controls remain disabled on v8. The 45 mappings are verified in production, preserving original holdings and zero aggregate differences. Existing tickers can be added in each account via the compact selector. The feature branch contains the scoped Boatyard Portfolio and TrimDeck views, defaulting to All Fleet. New ticker expansion remains intentionally excluded. Colors still provisional.
- No real holdings or secrets in public repository. Do not expose read or write actions to crew. Never use a real portfolio write merely for testing.
