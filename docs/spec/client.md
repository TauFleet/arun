# Client

The client calls agents for a caller, where the caller is (see [Protocol](protocol.md)): it lists
and describes a backend's agents, checks a call of one there, and hands the run to an adaptor,
which carries it to the backend and puts what comes back at the caller's paths. It is
`@sleepymug/arun`: the client SDK, and the default client, which puts the SDK and the adaptors
built into arun together as the environment and a config file say; and the `arun` command, built
on the default client.

## The SDK

```ts
import { createClient } from "@sleepymug/arun";
import { createRpcAdaptor } from "@sleepymug/arun/rpc";

const client = createClient({
  adaptors: { rpc: createRpcAdaptor({ transport }) },  // each adaptor, by name, made by the caller
  adaptor: "rpc",                                      // the one a verb goes through when it names none
});

const agents = await client.agents();                                  // what the backend runs
const planTrip = await client.describe("plan-trip");                   // what a call of one takes

const result = await client.run("plan-trip", call, { cwd, signal });    // start, finish, release

const run = await client.start("plan-trip", call, { cwd });             // or start a run …
const { state } = await run.status();                                   // … look in, at once …
const first = await run.finish();                                       // … finish, as often as asked …
const { format, events } = await run.trace();                           // … see what its agent did …
await run.release();                                                    // … and release

const same = client.hydrate(run.id);                // the run again, from its id, in any process …
await same.finish({ targets: { itinerary: "itinerary.md" } });  // … given where its outputs go
const all = await client.runs();                    // every run the backend knows
```

A **call** is typed as `Call`, `{ files?, args? }`, each file a path, a list of paths, or a
`GivenFile`, `{ mode, path, kind? }`, whose `path` an `out` may leave out, as [Calls](calls.md) has
it. `readCall(json)` reads any JSON as one, such as what a command line or a model gives, its form
checked, not yet against an agent, throwing, listing every problem. The client reads every call so
before it checks it against its agent, whatever its type says, so a call parsed from JSON may be
passed as it is.

The client's verbs each go through `adaptor`, an adaptor's name, by default the client's:

- `agents({ adaptor, signal })` gives every agent the backend runs, described, in the order of
  their names (see [Agents](agents.md)).
- `describe(name, { adaptor, signal })` gives the agent `name`, described, and throws for a name
  the backend runs no agent of.
- `check(name, call, { cwd, adaptor, signal })` describes the agent, resolves `call` against it,
  its paths against `cwd`, and checks the args against the schema and their placeholders (see
  [Calls](calls.md)), and the caller's paths, as a run's are when it starts (see
  [Paths](paths.md)), without starting it. It gives the call resolved: each file's mode, kind and
  base, its path, absolute, and the args, from which a caller lists the run's targets before it
  starts. It throws, listing every problem it finds.
- `start(name, call, { cwd, adaptor, signal })` checks the run as `check` does, but for the paths
  of `out` files, which it may leave out (see [Later results](calls.md#later-results)), then hands
  the adaptor its job (see [Protocol](protocol.md#what-is-modelled)), and gives the **run**, a
  handle on it, which holds the targets the call gave. It throws when the run cannot start: the
  call does not fit the agent, or the backend refuses it.
- `hydrate(id)` makes the run of `id` again, from its id alone: a run started by this client or
  another, in this process or another, which holds no targets. It throws for an id that names no
  adaptor of the client's, at once: whether its backend knows the run, its verbs find out.
- `run(name, call, { cwd, adaptor, signal, trace })` starts a run, finishes it, gives its trace to
  `trace`, if given, then releases it, and gives its result. Once it started, whatever stops it,
  aborting `signal`, the finishing failing, or `trace` throwing, releases it, and `run` throws
  why. Its call gives every path, as `check` asks.
- `runs({ adaptor, signal })` gives every run the backend knows, until it is released: its `id`,
  as `hydrate` takes it, its `agent`'s name, and its `status`.

A run, as `start` and `hydrate` give it:

- `id` is the run's id, `<adaptor>:<the adaptor's id>`, all that another process needs of it.
- `status({ signal })` gives where the run is, at once, as its adaptor says: `{ state:
  "running" }`, or `{ state: "ended", result, ok, failure }`, with its latest result's number (see
  [Protocol](protocol.md#what-is-modelled)).
- `result({ targets, cwd, signal })` has the adaptor put the outputs of the run's latest result at
  its targets, at once, and gives the **result**, `{ result, ok, text, failure }`: its number,
  whether it succeeded, the agent's final text, and why it failed, when it did. `targets` are
  paths by file name, relative to `cwd`, by default the working directory, as
  [Later results](calls.md#later-results) has them; by default those the run holds. It throws for
  a run that has no result yet, and, putting nothing, for targets that do not fit (see
  [Paths](paths.md)), or that the result gives nothing back for, when the run succeeded. The run
  is kept: asking again gives the latest result, which need not be the same, and puts its outputs
  again (see [Protocol](protocol.md#a-runs-life)). A report that does not fit the run is a result
  that failed.
- `trace({ signal })` gives the run's trace, what its agent did so far, `{ format, events }`, as
  its backend records it (see [Protocol](protocol.md#traces)).
- `finish({ targets, cwd, signal })` asks the run's status until it has ended, pausing between, at
  first for a tenth of a second, each pause twice the last, up to two seconds; then gives its
  result, as `result` does: the client's own verb, which the adaptor never sees.
- `release()` drops the run on its backend, stopping it if it has not ended; then the run's every
  verb throws, as its backend knows it no more.

Aborting `signal` stops the verb it is given to, which throws its reason: it stops the waiting,
not the run, but for the client's `run`, which releases it.

## Adaptors

An **adaptor** is anything with `agents`, `describe`, `submit`, `status`, `result`, `trace`,
`release` and `runs` (see [Protocol](protocol.md#a-backends-agents)), which the client is given,
never loads. It is the part of the client that takes in what its backend sends, and checks it
before it gives it on, or puts anything at the caller's paths, with the transfer helpers or as it
will (see [Protocol](protocol.md#transfer)).

The **rpc** adaptor, `createRpcAdaptor({ transport, project })`, of `@sleepymug/arun/rpc`, carries
the verbs to a backend that serves `arun.v1`, over a Connect transport, such as
`rpcTransport({ socket, path })`'s (see [The rpc adaptor](rpc.md)).

The **fleet** adaptor, `createFleetAdaptor({ project })`, is the rpc adaptor over fleet's transport
to its service `arun`, which fleet finds, so that arun names nothing of fleet's (see
[The fleet adaptor](rpc.md#the-fleet-adaptor)).

The **loopback** adaptor, `createLoopbackAdaptor({ agents })`, is a backend of its own, in the
client's process, which runs the agents it is given, each its description and a function, `run({
placed, signal, trace })`, that does the run and gives how it ended. It packs a job as a tar archive
(see [Serialization](serialization.md)), its backend admits and places it with the backend's
helpers (see [Backend](backend.md)), in a folder of its own, runs the agent on it, as the run goes
on, and keeps the result, as an archive too, with the run's status and trace, in memory, until the
run is released, which aborts `signal` if it has not ended. Its trace's format is
`arun-loopback`: its own events, `admitted`, with the envelope, and `ended`, with how the run ended,
and between them what the agent adds, with `trace(event)`. It is for tests, and for a program that
serves its own agents to itself.

## The default client

```ts
import { defaultClient } from "@sleepymug/arun";

const arun = await defaultClient();             // as the arun command makes its client
const result = await arun.run("plan-trip", call);
arun.adaptor;                                   // the adaptor its verbs go through, such as "fleet"
```

`defaultClient({ adaptor, cwd, env, adaptors })` is the client the `arun` command runs on, each part
as the environment, `env`, by default `process.env`, and the config file say, unless given:

- Its adaptors are the ones built into arun, `defaultAdaptors(env, cwd, config)`: `fleet`, fleet's
  service `arun`, as fleet finds it; and `rpc`, the backend at its socket, `$ARUN_RPC_SOCKET`, its
  calls below `$ARUN_RPC_PATH`, or the config file's; each told `cwd`, by default the working
  directory, as the run's `project`.
- A verb goes through `adaptor`, or `$ARUN_ADAPTOR`, or the config file's `adaptor`, or `fleet`,
  which the client's `adaptor` says.

It reads the config file as it is made (see [The config file](#the-config-file)), which fails
for one that is not one; `loadConfig(configFile(env))` reads it alone.

## The `arun` command

```
arun agents [--adaptor <name>]                   the agents of the backend, a line each
arun describe <agent> [--adaptor <name>]         what an agent takes, as JSON
arun usage <agent> [--adaptor <name>]            how to run an agent, as text
arun check <agent> [call] [--adaptor <name>]     check a call of an agent, without running it
arun run <agent> [call] [--adaptor <name>] [--trace <file>] [--text]
arun exec <program> [arg …]                      run a node program on the SDK
arun start <agent> [call] [--adaptor <name>]
arun status <run>
arun result <run> [name=path …] [--text]
arun trace <run>
arun finish <run> [name=path …] [--release] [--trace <file>] [--text]
arun release <run>
arun runs [--adaptor <name>]
```

The command is the SDK on the default client, its working directory the caller's folder: a verb
of the client's, or of a run's, by its id. It is made for one run with simple inputs, as a person
or an agent types it: what is more, several runs, runs that depend on one another, or a call made
from data, is a program's, on the SDK.

### The call

A call is given as **pairs**, after the agent's name, each a name, and its value:

```
arun run plan-trip wishes=wishes.md trip=portugal itinerary=itinerary.md \
    cities:='["Lisbon", "Porto"]' notes='Ben booked his flight: ${trip}/ben.pdf'
```

- `name=value` gives `value`, a string: to a file the agent declares, as its path, relative to the
  working directory; to anything else, as an arg.
- `name:=json` gives the JSON `json`, parsed: to a declared file, as it is given in a call, a path,
  a list of paths, or the file with its mode; to anything else, as an arg.
- A declared file given `=` more than once is given the list of its paths, in order. Any other
  name given more than once is refused.
- Pairs give the top-level args alone, and the declared files: an extra file, or anything else of a
  call, the call gives as JSON, `--call <file>`, `-` for stdin, or `--call-json '<json>'`, which
  the pairs then add to, each replacing what the JSON gives its name.

A name is split from its value at its first `=`, and a `:` before it makes the value JSON. The
command describes the agent before it reads the call, to tell a file from an arg, then reads the
call as `readCall` does, and checks it as `check` does. Without pairs or JSON, the call is `{}`.

`start` may leave out the `out` files' pairs, and gives its run's id to the verbs that take it
later, which keep nothing of the call: `result` and `finish` take the targets as pairs after the
run's id, `name=path`, relative to the working directory, and put the outputs of those files
alone (see [Later results](calls.md#later-results)):

```
id=$(arun start plan-trip wishes=wishes.md trip=portugal cities:='["Lisbon"]')
arun finish "$id" trip=portugal itinerary=itinerary.md --release
```

### Programs

`arun exec <program> [arg …]` runs `program`, such as a script written for the task at hand, a file
of JavaScript, or of TypeScript that Node.js runs as is, with the `node` that runs the command,
given the args after it as its own, and exits as it exits. Its imports of `@sleepymug/arun`, and of
its subpaths, find the package the command is of, wherever the program is and whatever is around
it, so a script on the SDK needs no `node_modules` of its own, and is of the command's version.

```sh
cat > trips.mts <<'EOF'
import { defaultClient } from "@sleepymug/arun";

const arun = await defaultClient();
console.log(await Promise.all(["Lisbon", "Porto"].map(city =>
  arun.run("plan-trip", {
    files: { wishes: "wishes.md", trip: city.toLowerCase(), itinerary: `${city}.md` },
    args: { cities: [city], travelers: ["Ana", "Ben"] },
  }))));
EOF
arun exec trips.mts
```

### What it prints

- `agents` prints each agent a line, its name, and what it does, if its description says.
- `describe` prints the agent's description, as JSON; `usage`, how to run the agent, for whoever
  types it: its description, the pairs of its files, with their modes, kinds and descriptions, and
  of its top-level args, with their types and descriptions, and where the rest of its schema is,
  `arun describe`.
- `start` prints the run's id.
- `run`, `result` and `finish` print the result as JSON, `{result, ok, text, failure}`; with
  `--text`, the agent's final text alone, and why the run failed, if it did, on stderr.
- `status` prints the status as JSON; `runs`, each run the backend knows, a line of JSON each,
  `{id, agent, status}`.
- `trace` prints the trace as JSON Lines: a line `{"format": …}`, then each event, a line each.
  `--trace <file>` has `run` and `finish` write it so to the file, relative to the working
  directory, once the run finished.
- `finish --release` releases the run once it finished, and its trace, if asked, is written, even
  when the trace could not be: what stops the finishing releases nothing.

It exits with:

| Code | When |
|---|---|
| 0 | it did what it was asked; for `run`, `result` and `finish`, the run succeeded |
| 1 | the run failed |
| 2 | the command line is not one: a verb, an option, or a pair it does not take |
| 3 | it could not do what it was asked: the backend runs no such agent, the call does not fit it, the backend refuses or cannot be reached, or does not know the run, or the targets do not fit |
| 130 | it was interrupted |

`exec` exits as its program does, or, for a program a signal ended, with 128 and the signal's
number.

The command keeps nothing of a run between commands, so it runs where it may write nothing but
the run's targets, as in a sandbox, through an adaptor that writes nothing else either, as fleet's.

A verb goes through `--adaptor`, or as the default client chooses; a run's verbs, through the
adaptor its id names. An interrupt stops what the command waits for: `run` releases its run, and
`finish` stops waiting, leaving the run as it is; a second interrupt ends the command at once,
releasing nothing. `exec` leaves an interrupt to its program, which a terminal sends it too, and
waits for it to end.

### The config file

The default client, and so the command, reads its config file, YAML, at `$ARUN_CONFIG`, or
`arun/config.yaml` in `$XDG_CONFIG_HOME`, or in `~/.config`. None there, or an empty one, says
nothing; one with anything else in it than the following fails the default client, and so every
command, saying where and why:

```yaml
# The adaptor a verb goes through, unless --adaptor or $ARUN_ADAPTOR names one.
adaptor: fleet
# The options of the adaptors built into arun, each optional.
adaptors:
  rpc:
    # The backend's socket, unless $ARUN_RPC_SOCKET names one: relative to the file's folder, a
    # leading ~ the user's home.
    socket: ~/backend.sock
    # What its calls' paths start with, if anything.
    path: /arun
```

The command line, or the default client's options, come first, then the environment, then the
file, then the defaults.
