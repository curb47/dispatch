# Coding Agent Guide

Instructions for AI coding agents working in this codebase.

## Role & Scope

You are responsible for feature implementation, bug fixes, refactoring, and test writing in the Dispatch platform. This is a TypeScript (Bun) project — an AI agent execution platform with a Hono REST API, React UI, and multi-provider LLM integration.

## Context Pointers

| What | Where |
|------|-------|
| Architecture & layers | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Code conventions | [docs/BEST-PRACTICES.md](docs/BEST-PRACTICES.md) |
| Project config & commands | [CLAUDE.md](CLAUDE.md) |
| Platform spec | [specs/implemented/agent-platform.md](specs/implemented/agent-platform.md) |
| Future specs | [specs/future/](specs/future/) |
| Environment variables | [.env.example](.env.example) |

## Decision Authority

### Autonomous (no approval needed)
- Fix type errors, lint issues, and test failures
- Refactor within existing patterns (extract functions, rename, move files)
- Add or update tests
- Fix bugs where the root cause is clear

### Requires human approval
- Add new dependencies to `package.json`
- Change architecture patterns or layer boundaries
- Modify database schema (`src/db/schema.ts`)
- Break existing API contracts (route signatures, event shapes)
- Delete or significantly restructure files

## Quality Gates

All of these must pass before submitting work:

```bash
bun tsc --noEmit        # Type check — zero errors required
bun test                # All tests pass
```

## Workflow by Task Type

### Feature Implementation
1. Read the relevant spec in `specs/future/` or `specs/implemented/`
2. Read `docs/ARCHITECTURE.md` to understand which layer the work belongs in
3. Plan the implementation — identify files to create/modify
4. Implement, following conventions in `docs/BEST-PRACTICES.md` and `CLAUDE.md`
5. Add tests alongside the implementation
6. Run quality gates
7. Commit with conventional commit message (`feat:`, `fix:`, `refactor:`, `chore:`)

### Bug Fix
1. Reproduce or understand the failure (read error messages, tests, logs)
2. Trace to root cause — read the relevant source files
3. Fix the issue
4. Add a test that would have caught it
5. Run quality gates
6. Commit with `fix:` prefix

### Dependency Update
1. Check changelog/release notes for breaking changes
2. Update `package.json`
3. Run `bun install`
4. Run quality gates
5. Commit with `chore:` prefix

## Key Conventions

- **Strict TypeScript** — never use `any`, use `unknown` with narrowing
- **Functions under 30 lines**, files under 200 lines
- **kebab-case** files, **camelCase** functions, **PascalCase** types, **UPPER_SNAKE_CASE** constants
- **Interfaces for contracts**, types for data shapes and unions
- **Dependency injection** — accept collaborators via constructor, don't import singletons
- **Error values** for expected failures, exceptions only for unrecoverable errors
- **Conventional commits** — `feat:`, `fix:`, `chore:`, `refactor:`

## Project Stack

- **Runtime**: Bun (runs `.ts` directly, no build step)
- **API**: Hono with Zod validation
- **Database**: PostgreSQL via Drizzle ORM
- **UI**: React 19 + Vite + Tailwind CSS v4
- **LLM Providers**: Anthropic, OpenAI, Google Gemini (behind a shared `Provider` interface)
- **Testing**: Bun's built-in test runner
