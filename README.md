# arun

**arun** calls agents with files and JSON. A backend runs agents, each by its name, and describes
what a call of each takes: the caller's files, each one the agent reads, writes, or both, and JSON
args a JSON Schema describes. The `arun` command, or the client SDK, lists and describes a
backend's agents, checks a call of one where the caller is, and hands the run to an **adaptor**,
which carries it to the backend, and puts what comes back at the caller's paths. How an agent is
made, and how it runs, is its backend's: arun's API is what every caller relies on of any of them.

- [ARUN.md](ARUN.md): calling agents in brief, for a model: how to find one, call it, and what a run
  promises. The package exports it as `@sleepymug/arun/ARUN.md`, for a runtime to give its agents.
- [docs/spec/](docs/spec/index.md): the spec; [protocol.md](docs/spec/protocol.md) has the parts
  of the runtime, and the modules.
- [docs/VOCAB.md](docs/VOCAB.md): the names of things.

| Module | Import | What it is |
|---|---|---|
| `src/api` | `@sleepymug/arun/api` | arun's API as JSON and paths: a description, a call, its paths, placeholders, envelopes, jobs, reports, statuses, traces |
| `src/client` | `@sleepymug/arun` | The client SDK: `createClient`, the `Adaptor` it takes ([client.md](docs/spec/client.md)) |
| `src/backend` | `@sleepymug/arun/backend` | What a backend needs to check what it is sent: `admit`, `place`, `collect` ([backend.md](docs/spec/backend.md)) |
| `src/transfer` | `@sleepymug/arun/transfer` | Helpers for moving files: contents, checked as they come, and outputs put at their targets |
| `src/wire-tar` | `@sleepymug/arun/wire-tar` | Calls and results as tar archives, and the tar codec ([serialization.md](docs/spec/serialization.md)) |
| `src/adaptors` | `@sleepymug/arun/adaptors` | The loopback adaptor, a backend in the same process running agents given as functions |
| `src/rpc` | `@sleepymug/arun/rpc` | The rpc adaptor, agents of a backend that serves `arun.v1` over Connect, the fleet adaptor, to fleet's service `arun`, and the routes for such a backend ([rpc.md](docs/spec/rpc.md)) |
| `src/setup` | `@sleepymug/arun` | The default client, `defaultClient()`, as the `arun` command makes its client: its adaptors and the config file ([client.md](docs/spec/client.md#the-default-client)) |
| `src/cli` | the `arun` command, and `@sleepymug/arun/cli`, which runs it | `agents`, `describe`, `usage`, `check`, `run`, `exec`, `start`, `status`, `result`, `trace`, `finish`, `release`, `runs` |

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
