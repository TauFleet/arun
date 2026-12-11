# Protocol

arun runs agents as a service. The **runtime** this spec speaks of is two parts, in two places:

```
 caller ──► client: the arun command, or the client SDK ═══ wire ═══► backend: runs its agents
            its adaptor asks, packs, carries, unpacks
```

- The **client** runs where the caller is: the `arun` command, or the client SDK (see
  [Client](client.md)). It asks a backend for its agents' descriptions, reads and checks a call
  against one, and the caller's paths, and hands the run to one of its **adaptors**, each the part
  of the client that talks to one backend, chosen by name among those the client is given. An
  adaptor packages the files, carries them, and puts the outputs at the caller's paths. The
  adaptors built in are the **rpc** adaptor, whose backend serves `arun.v1` over Connect (see
  [The rpc adaptor](rpc.md)), the **fleet** adaptor, the rpc adaptor to fleet's service `arun`, and
  the **loopback** adaptor, whose backend is its own, in the client's process, running agents
  given to it as functions.
- The **backend** runs the agents. Which agents it runs, how it makes them, and where and how each
  runs, the model, its tools and its isolation, are the backend's. A backend may be in front of
  others, as a gateway that lists the agents of several, and carries each run to the one that runs
  its agent: to a client, it is one backend. What every backend does alike with what it is sent,
  `@sleepymug/arun/backend` does for it (see [Backend](backend.md)).

What a runtime must do, the side that does it does: the client checks a call and its paths (see
[Calls](calls.md) and [Paths](paths.md)) before the run goes anywhere, and its adaptor puts the
outputs (see [Results](results.md)); the backend checks the call again, chooses the places, expands
the args, runs the agent, and checks what it left.

## What is modelled

The protocol models JSON and paths alone. How a file's content travels, all at once or in parts,
streamed, compressed, deduplicated or fetched from elsewhere, is the adaptor's and its backend's,
so that they can do it as well as they know how.

- **The description**: an agent's name, what it does, and what a call of it takes, its files and
  the schema of its args (see [Agents](agents.md)).
- **The envelope**: the call, checked against the agent, without the caller's paths. Its `files`,
  by name, each with its `mode`; its `base`, the base name its place keeps (see
  [Calls](calls.md#places)), not empty, not `.` or `..`, with no `/` and no NUL; and its `kind`,
  `file` or `dir`, which an `in` and a `replace` have, the kind of what is at its path, and an `out`
  may, as what the agent must leave; and `args`, as the caller gave them, their placeholders not
  yet expanded. Nothing else: the caller's paths stay the caller's.

  ```json
  {
    "files": {
      "notes":  { "mode": "in",    "kind": "file", "base": "notes.txt" },
      "site":   { "mode": "replace", "kind": "dir",  "base": "site" },
      "counts": { "mode": "out",                   "base": "counts.txt" }
    },
    "args": { "top": 10 }
  }
  ```

- **The job**: what the client hands its adaptor: the agent's name; the envelope; and the caller's
  path of each `in` and `replace` file, or, for an `in`, its paths.
- **The targets**: where the client asks its adaptor to put a run's outputs: a path of the
  caller's for each `out` and `replace` file whose output it wants, by the file's name, its
  **target** (see [Later results](calls.md#later-results)).
- **The report**: how a run ended, and what it gives back: `ok`, whether it succeeded; `text`, the
  agent's final text, empty when it gave none; `failure`, why it failed, only when it did; and
  `outputs`, by the name of each `out` and `replace` file it gives back, its `kind`. A run that
  succeeded gives back every one; one that failed gives back none.

  ```json
  { "ok": true, "text": "Replaced 12 words.", "outputs": { "site": { "kind": "dir" }, "counts": { "kind": "file" } } }
  ```

- **The status**: where a run is: `running`, until it has a result; then `ended`, with `result`,
  the latest result's number, counting from 1, `ok`, whether that result succeeded, and `failure`,
  why, only when it did not. A later result has the next number; the run does not go back to
  `running`.

  ```json
  { "state": "ended", "result": 1, "ok": false, "failure": "the agent stopped: out of turns" }
  ```

- **The trace**: what a run's agent did, so far, for a person looking into the run (see
  [Traces](#traces)): `format`, the backend's name for the form of its events, and `events`, in
  order, each anything JSON.

  ```json
  { "format": "dsh-session-events", "events": [{ "type": "user/message" }, { "type": "turn/end" }] }
  ```

- **A listed run**: a run as its backend lists it: its `id`, its `agent`'s name, and its `status`.

## A backend's agents

```ts
interface Adaptor {
  agents(signal?: AbortSignal): Promise<readonly Agent[]>;
  describe(name: string, signal?: AbortSignal): Promise<Agent>;
  // … and a run's life, below
}
```

- **Agents.** The adaptor gives every agent its backend runs, described, in the order of their
  names.
- **Describe.** The adaptor gives the agent of a name, described, or refuses a name its backend runs
  no agent of.

Each description is checked, as a description and, for `describe`, as the agent asked for, before
the adaptor gives it on (see [Trust](#trust)).

## A run's life

```ts
interface Adaptor {
  submit(job: Job, signal?: AbortSignal): Promise<string>;
  status(id: string, signal?: AbortSignal): Promise<Status>;
  result(id: string, targets: Targets, signal?: AbortSignal): Promise<{ result: number; report: Report }>;
  trace(id: string, signal?: AbortSignal): Promise<Trace>;
  release(id: string): Promise<void>;
  runs(signal?: AbortSignal): Promise<readonly ListedRun[]>;
}
```

- **Submit.** The adaptor hands the run to its backend, which may refuse it: an agent it does not
  run, a call that does not fit the agent, or one it cannot run. It gives the run's **id**, which
  means the same run to it in any process.
- **Status.** The adaptor gives the run's status, at once: running, or ended, with its latest
  result's number and how that result ended.
- **Result.** The adaptor puts the outputs of the run's latest result at the targets, as
  [Results](results.md) has it, each replacing what is there, and gives the result's number
  and its report, at once. It puts no output it is given no target for, and refuses a target the
  result gives nothing back for, when the run succeeded, before it puts anything. It refuses a run
  that has no result yet. It deletes nothing, here or on the backend, and may be asked again: each
  time it gives a whole result, the latest, which need not be the same, as when the agent has since
  been asked to improve it, and puts its outputs again, replacing what an earlier result put there.
- **Trace.** The adaptor gives the run's trace, what its agent did so far, whether the run has
  ended or not (see [Traces](#traces)).
- **Release.** The backend drops the run, stopping it if it has not ended; then nothing else
  knows it. There is no other way to stop a run.
- **Runs.** The adaptor gives every run its backend knows, until it is released, each listed.

These are the whole contract of a run, of an adaptor and of the backend behind it: none of them
waits for the run. **Finish** is not among them: it is the client's verb, in the SDK and the `arun`
command, which asks the run's status until it has ended, pausing between, each pause longer than
the last, then asks for its result. So an adaptor and a backend never see a finish, nor what the
client makes of these, such as its `run`, which starts a run, finishes it and releases it.

The client keeps nothing of a run but in the run it gives, which holds the targets its call gave:
a run's id, `<adaptor>:<the adaptor's id>`, is all another process needs to finish or release it,
given the targets, as the `arun` command's `finish` is (see [Later results](calls.md#later-results)).
Runs nest: an agent that calls an agent, through the `arun` command or the SDK, is the caller of
that run, if its backend gives it a client; the backend can make it as a client does.

Which agents and runs a caller reaches, and so which a backend lists, is the backend's, as it
learns who calls from what carries the call, never from the call itself (see
[The rpc adaptor](rpc.md#the-service)).

## Traces

Every run has a trace, from when it is submitted until it is released, which its backend keeps:
what its agent did, as far as the run got, as the backend records it. It is for a person looking
into a run, not a result (see [Results](results.md)): its `format` is the backend's to name, and
what its events hold, the backend's to choose, and may change from one version of a backend to the
next. Nothing relies on it: not an agent, not a caller's program, and not whether the run
succeeded. A trace may hold what the run's files and its agent's tools did, so it goes only to
whoever may finish the run.

## Trust

Neither side trusts what the other sends. The backend checks an envelope, as an envelope, then
against the description of the agent it names, before it takes any file, and the files once it
placed them, before it runs anything. The adaptor, being the part of the client that takes in what
the backend sends, checks each description, as a description, before the client checks a call
against it; and the report, as a report and against the targets, and each output, its kind and its
symlinks, which lead, relative and through any further symlinks, all relative, to something in it
(see [Paths](paths.md)), before it puts anything at the caller's paths: what breaks the protocol is
a run that failed, which puts nothing. It puts nothing but at the targets it is given, so a backend
reaches no path its caller did not name. It checks a status, a result's number, a trace and a
listed run as their forms, refusing what does not fit them. The client checks the report the
adaptor gives it against the targets too.

## Transfer

What moving the files asks, an adaptor and a backend may do with `@sleepymug/arun/transfer`, or as
they will:

- **Contents**: a file or a directory as a stream of entries, the content's own first, then, for a
  directory, each entry under it, each directory before what it holds, with its path in the
  content, `/`-separated, its type, a directory, a regular file or a symlink, its permission bits,
  a file's bytes, read as they are read, and a symlink's target. `readContents` reads them from the
  file system, `jobContents` a job's, `extractContent` makes them there again, and `checkContents`
  checks them as they come from elsewhere: each content as named, once, its entries in order, and
  its symlinks inside it.
- **Delivery**: `deliver` checks a report against the targets, stages the content of each output
  it is given a target for apart, checked whole, and only then puts each at its target, replacing
  what is there; `putOutputs` puts outputs staged otherwise, which the API's `checkOutputs`
  checks.

[Serialization](serialization.md) gives one way to carry it all, tar archives, which the rpc and
loopback adaptors use.

## Modules

`@sleepymug/arun` is built of modules that know of one another only as follows, each taking what
it uses as arguments, never loading it by name:

| Module | What it is | What it uses |
|---|---|---|
| `api` (`@sleepymug/arun/api`) | arun's API as JSON and paths: reading and checking a description, a call and its paths, the placeholders, the envelope, the job, the targets, the report, a status and a trace | nothing |
| `client` (`@sleepymug/arun`) | The client SDK, and the `Adaptor` it takes | `api` |
| `backend` (`@sleepymug/arun/backend`) | What a backend needs to check what it is sent, and what it sends back | `api` |
| `transfer` (`@sleepymug/arun/transfer`) | Contents, and delivery, for adaptors and backends | `api` |
| `wire-tar` (`@sleepymug/arun/wire-tar`) | Calls and results as tar archives, and the tar codec | `api`, `transfer` |
| `adaptors` (`@sleepymug/arun/adaptors`) | The loopback adaptor | any of the above |
| `rpc` (`@sleepymug/arun/rpc`) | The rpc adaptor, its transport, the fleet adaptor, the routes for a backend, and `arun.v1`, generated | any of the above |
| `setup` (`@sleepymug/arun`) | The default client, which puts the client and its adaptors together as the environment and the config file say | `api`, `client`, `adaptors`, `rpc` |
| `cli` | The `arun` command, on the default client | `api`, `client`, `setup` |

Neither the client nor the backend's helpers know how files move.

## Open

- Asking a run's agent to improve its result, after which its status gives the new one's number,
  and its result the new one; and asking for a result by its number.
- A trace that streams, as the run goes on, rather than given whole.
- Content a backend already holds, which a call could name by a digest rather than carry.
