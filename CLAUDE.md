# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Key Documentation

- [README.md](README.md) — Project overview, setup, and commands
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Patterns, structure, and extension guides
- [docs/BEST-PRACTICES.md](docs/BEST-PRACTICES.md) — Conventions extracted from the codebase
- [CODING-AGENT.md](CODING-AGENT.md) — Guide for AI coding agents working in this codebase
- [specs/implemented/agent-platform.md](specs/implemented/agent-platform.md) — Platform architecture and implementation spec

## Code Quality Standards

### TypeScript Discipline

- **Strict mode is non-negotiable** — all code must pass `strict: true` type checking
- Prefer explicit types on function signatures; infer within function bodies
- Use `type` for data shapes and unions; use `interface` for contracts that will be implemented
- Never use `any` — use `unknown` with type narrowing when the type is truly unknown

### Function & File Size

- **Functions**: Target under 30 lines. If a function exceeds 50 lines, it should be decomposed
- **Files**: Target under 200 lines. If a file exceeds 300 lines, split by responsibility
- Each function should do one thing and do it well
- If you need a comment to explain *what* a block does, extract it into a named function

### Clean Separation of Concerns

- Each layer has a single responsibility — translation, execution, or orchestration
- Modules should not reach into other layers' internals
- Types are shared contracts — defined once in `types.ts` files, imported everywhere

### API Abstraction

- Components that serve the same role must implement a shared interface
- Calling code should depend on interfaces, never on concrete implementations
- New implementations must conform to existing interfaces without modifying shared types
- Prefer classes for components with state, dependencies, or multiple methods
- Use factory functions only for simple one-off adapters
- Use const objects only for static configuration

### Testability

- Design for dependency injection — accept collaborators via constructor, don't import singletons
- Keep side effects (API calls, I/O) at the boundaries
- Components should be testable in isolation with mock dependencies

### Naming Conventions

| Element | Convention | Example |
|---------|-----------|---------|
| Files | kebab-case | `my-module.ts`, `string-utils.ts` |
| Functions | camelCase | `createProvider`, `parseResponse` |
| Interfaces/Types | PascalCase | `Provider`, `Message`, `Config` |
| Constants | UPPER_SNAKE_CASE | `MAX_RETRIES`, `DEFAULT_TIMEOUT` |

### Error Handling

- Return error values (not exceptions) for expected failures that callers need to handle
- Throw exceptions only for truly unexpected/unrecoverable errors
- Validate inputs at system boundaries (user input, external APIs) — trust internal code

### Anti-Patterns to Avoid

1. **Leaking third-party types across boundaries** — wrap external SDK types at the adapter layer
2. **Business logic in adapters** — adapters translate formats, nothing more
3. **God functions** — if a function needs complex logic, extract named helpers
4. **Hardcoded implementation selection** — use interfaces so callers are implementation-agnostic
5. **Mutable shared state** — avoid unless explicitly justified and documented

## Environment

- **Runtime**: Bun (executes `.ts` directly, no build step)
- **Package manager**: Bun (`bun install`, `bun run`)
- Secrets live in `.env` (gitignored) — see `.env.example` for required variables

## Commands

```bash
bun run dev               # API server with hot reload (port 3100)
bun run start:cli         # Standalone CLI agent
bun test                  # Run all tests
bun tsc --noEmit          # Type check
bun run db:up             # Start PostgreSQL
bun run db:migrate        # Apply schema
bun run db:seed           # Seed demo data
bun run db:seed-descriptors  # Generate semantic routing embeddings
```

## Git Practices

- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `chore:`, `refactor:`
- Do NOT delete merged branches unless explicitly asked
