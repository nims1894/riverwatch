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
Frontend scaffold on feature branch only. Existing app API does not yet implement ledger actions. No live release, no tested write endpoint and no actual account data committed here. Engine and alias edit controls deliberately not active. Theme accent colors are provisional pending comparison with Smart Meter.
