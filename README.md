# arun

**arun** calls agents with files and JSON. A backend runs agents, each by its name, and describes
what a call of each takes: the caller's files, each one the agent reads, writes, or both, and JSON
args a JSON Schema describes. A **client**, where the caller is, lists and describes a backend's
agents, checks a call of one, and hands the run to an **adaptor**, which carries it to the backend,
and puts what comes back at the caller's paths. How an agent is made, and how it runs, is its
backend's: arun's API is what every caller relies on of any of them.

This package is arun's API and what implements it, for a client and for a backend: no command, and
no client of its own. [tau](https://github.com/TauFleet/tau) is a client on it, its SDK and the
`tau` command.

- [docs/spec/](docs/spec/index.md): the spec; [protocol.md](docs/spec/protocol.md) has the parts
  of the runtime, and the modules.
- [docs/VOCAB.md](docs/VOCAB.md): the names of things.

| Module | Import | What it is |
|---|---|---|
| `src/api` | `@sleepymug/arun` | arun's API as JSON and paths: a description, a call, its paths, placeholders, envelopes, jobs, reports, statuses, traces |
| `src/adaptor` | `@sleepymug/arun/adaptor` | The `Adaptor`, the part of a client that talks to one backend ([protocol.md](docs/spec/protocol.md)) |
| `src/backend` | `@sleepymug/arun/backend` | What a backend needs to check what it is sent: `admit`, `place`, `collect` ([backend.md](docs/spec/backend.md)) |
| `src/transfer` | `@sleepymug/arun/transfer` | Helpers for moving files: contents, checked as they come, and outputs put at their targets |
| `src/wire-tar` | `@sleepymug/arun/wire-tar` | Calls and results as tar archives, and the tar codec ([serialization.md](docs/spec/serialization.md)) |
| `src/loopback` | `@sleepymug/arun/loopback` | The loopback adaptor, a backend in the same process running agents given as functions |
| `src/rpc` | `@sleepymug/arun/rpc` | The rpc adaptor, agents of a backend that serves `arun.v1` over Connect, its transport, and the routes for such a backend ([rpc.md](docs/spec/rpc.md)) |
| `src/router` | `@sleepymug/arun/router` | The router, a backend in front of named upstreams, each a backend that serves `arun.v1`: their agents as one catalog, and each run carried to its upstream ([router.md](docs/spec/router.md)) |

## Commands

| Command | What it does |
|---|---|
| `pnpm install` | install |
| `pnpm gen` | generate `src/gen` from `proto/` with buf: `arun.v1.Agents` and `arun.v1.Runs`, and the schema with its comments |
| `pnpm typecheck` | type-check the sources and tests |
| `pnpm test` | build into `dist/`, then run the tests from it |
| `pnpm test:node-floor` | run the tests on the oldest Node arun runs on, its engines' floor, in Docker |
| `pnpm lint` | check the code against Google's [TypeScript style guide](https://google.github.io/styleguide/tsguide.html): gts's ESLint and Prettier, with the guide's rules (eslint.config.js) |
| `pnpm fix` | format the code, and fix what the linter can |
