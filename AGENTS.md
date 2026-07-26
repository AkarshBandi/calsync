# CalSync AI Agent Rules

## Core Directives
- Write **self-documenting code only** — no AI-generated comments. If code needs a comment to understand, refactor it.
- No `any` types unless absolutely unavoidable (and then document why).
- Every function must handle errors — no empty catch blocks.
- No dead code — remove unused imports, variables, and functions immediately.
- Prefer simple functions over abstractions. Cyclomatic complexity ≤ 10.
- All business logic must have unit tests.
- No hardcoded secrets, API keys, or credentials.
- Input validation via Zod for every API-facing function.

## Architecture Rules
- Engines are pure TypeScript modules with zero framework dependencies (no Next.js, no React).
- Each engine exports a single `index.ts` barrel.
- Engines communicate through typed interfaces only — no direct imports between engines.
- Use Luxon for all datetime operations. No native Date.
- Use bigint for bitmask operations.
- Tests must cover: happy path, edge cases (empty, full, boundaries), and error cases.
- Server actions in `apps/web/src/app/actions/` orchestrate engines + repositories.
- Repositories in `apps/web/src/lib/repositories/` implement engine interfaces via Drizzle queries.
- DB schema in `apps/web/src/db/schema.ts` — all 11 tables for auth + 5 engines.
- Better Auth at `apps/web/src/lib/auth.ts` with drizzle adapter.
- Root typecheck: `npm run typecheck` runs for each package and apps/web.
- Root test: `npm test` runs all 221+ tests across 22 files.

## Naming
- Functions: `verbNoun()` — `encodeDayMask`, `findSlots`, `intersectWeekMasks`
- Types: `PascalCase` — `WeekMask`, `TimeRange`, `AvailabilitySchedule`
- Files: `kebab-case.ts` — `bitmask.ts`, `expand.ts`
