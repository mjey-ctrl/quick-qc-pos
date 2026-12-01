# Phase 1 Plan — Quick QC Pop-up Tracker

## Stack (current)
- Single-file static web app: `index.html` (HTML + CSS + vanilla JS IIFE, no build step, no framework).
- Browser `localStorage` for cached rows (`qc_cache`), queued ops (`qc_queue`), config (`qc_url`, `qc_key`).
- Backend: Google Apps Script Web app via `fetch` (GET `action=list`, POST ops with `{key}`).
- Sync model: `flush()` replays queued ops → GET full list → replace cache → render. Online event + visibilitychange trigger sync.
- CSV export already exists in footer; must not change its output contract.

## How sync works (current)
1. On load: read cache + queue from localStorage.
2. `sync()` → `flush()` POSTs each queued op in order (add/delete), removing from queue on success → `apiGet()` → replaces `state.rows` with server rows (normalized) → saves cache.
3. Offline: ops accumulate in queue; `allRows()` merges cache + queued adds − queued deletes and marks pending.
4. `norm()` normalizes rows; `uid()` already generates client IDs (`Date.now().toString(36)+rand`).

## Phase 1 scope
1. **Menu buttons with preset prices** — already present; keep `MENU` array as source of truth. No change.
2. **Multi-item cart with change computation** — already present (`cart`, `cartTotal`, cash box, change display). Keep; ensure staff attribution on charge.
3. **Staff name on every entry** — add `staff` field to entry + queue op + norm + CSV? CSV header currently excludes staff; to not break export, keep header as-is OR add `staff` column. Decision: keep existing 8 columns unchanged for backward compat; staff stored separately. Actually to be safe and useful, add `staff` to the end of CSV header only if user agrees. Default: keep header unchanged to honor "don't break CSV export".
4. **Edit/void with undo** — new capability:
   - Entry row gets Edit + Void buttons.
   - Edit opens inline form (item, qty, amount, payment, customer, note, date, staff) → queues `{action:'edit', id, patch}`.
   - Void = soft delete: queue `{action:'void', id, reason}` instead of hard delete; render strikethrough "Voided".
   - Undo: 5-second toast with Undo button reverting the queued op (splice from queue) before sync flushes. After flush, undo becomes a new compensating op.
5. **Offline queue with auto-sync** — already present; ensure edit/void ops flow through same queue + `allRows()` merge logic.
6. **Unique entry IDs** — strengthen `uid()` to `crypto.randomUUID()` when available, fallback to current scheme. Ensure no duplicate IDs across queued ops (currently POS uses `now+i`; keep but use uid()).
7. **Append-only sync** — backend contract change: instead of GET full list replacing cache, sync should append new server rows not already in cache (by id). Keep fallback to full replace if server returns `replace:true` or queue empty after flush. This avoids clobbering local pending edits. Implement client-side merge: `mergeRows(serverRows)` upserts by id, preserves pending local rows.

## Files to change
- `index.html` only (single file). All changes in `<script>` and minor markup.

## Implementation steps (after approval)
1. Add `staff` to config/state; setup screen asks for staff name (stored `qc_staff`); every `add`/`edit` op includes `staff`.
2. Strengthen `uid()`.
3. Add `action:'edit'` and `action:'void'` handling in `flush()` (POST as-is; server applies).
4. Update `allRows()` merge: apply edit patches and void flags from queue; render voided state.
5. Add Edit/Void buttons to log row; inline edit form; undo toast.
6. Change sync post-flush from full replace to append/upsert merge; keep `norm`.
7. Keep CSV export header/output exactly as before (staff not added) to avoid breaking.

## Risks / non-goals
- Backend (Apps Script) must support `edit`/`void` ops and return rows with `voided` flag; client assumes backward compat (unknown ops ignored).
- No framework; inline DOM manipulation only.
- No tests in repo; manual smoke test on mobile viewport.

## Confirmation needed
Please confirm Phase 1 scope and the "keep CSV header unchanged" decision before I implement.