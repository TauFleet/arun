# The rpc adaptor

The **rpc** adaptor carries the client's verbs to a backend that serves `arun.v1`, two Connect
services, such as a gateway's that lists the agents of the backends behind it, and carries each run
to the one that runs its agent. It is built in: the `arun` command has it as `rpc`, and
`createRpcAdaptor`, of `@sleepymug/arun/rpc`, makes it for a client, over a **transport** the
caller gives; the **fleet** adaptor is it over fleet's (see [The fleet adaptor](#the-fleet-adaptor)).

## The service

`arun.v1.Agents` (`proto/arun/v1/agents.proto`) is a backend's agents (see
[Agents](agents.md)):

| Method | Takes | Gives |
|---|---|---|
| `List` | nothing | `{agents}`, each an `Agent`, in the order of their names |
| `Describe` | `{name}` | `{agent}` |

An `Agent` is a description: `name`; `description`, if any; `files`, in their order, each with its
`name`, `mode`, `kind`, unspecified when it may be either, and `description`; and `args`, the
schema, as a `google.protobuf.Struct`, if any. `Describe` refuses a name the backend runs no agent
of as `not_found`.

`arun.v1.Runs` (`proto/arun/v1/runs.proto`) is a run's life, as [Protocol](protocol.md#a-runs-life)
has it:

| Method | Takes | Gives |
|---|---|---|
| `Submit` | first `{start: {agent, project?}}`, then the call, as a tar archive (see [Serialization](serialization.md)), in chunks | `{id}`, the run's |
| `Status` | `{id}` | `{state}`: `{running}`, or `{ended: {result, ok, failure?}}` |
| `Result` | `{id}` | first `{result}`, the latest result's number, then the result, as a tar archive, in chunks |
| `Trace` | `{id}` | `{format, events}`, the events as JSON values |
| `Release` | `{id}` | nothing |
| `List` | nothing | `{runs}`, each `{id, agent, state}` |

- **Submit** starts a run of the agent `agent` for the call, and gives its id. `project`, absolute,
  is the caller's folder, such as its working directory, which the backend may use, as for where it
  lists the run, or the backend's to choose without it. The backend refuses an agent it does not
  run as `not_found`, and a call that does not fit it as `invalid_argument`.
- **Status** gives where the run is, at once.
- **Result** gives the run's latest result, at once, each time it is asked, and refuses a run that
  has none yet, as `failed_precondition`.
- **Trace** gives what the run's agent did so far, its format the backend's.
- **Release** drops the run, stopping it if it has not ended.
- **List** gives every run the backend knows, until it is released.

A run the backend does not know is `not_found`. The adaptor checks each description as a
description, and as the agent asked for, a status, a result's number, a trace and a listed run as
forms, and a result as [Protocol](protocol.md#trust) asks of every adaptor, with `unpackResult`,
before it puts anything at the caller's paths: what breaks the protocol is a run that failed. A
failed call is an error, its message the backend's.

Who the caller is, the backend learns from the transport, not from the request: it is no field of
the services. `routes(backendOf)` serves both services for a backend, `backendOf` giving the
`Backend` that serves each call from the call's context, as from who the headers of a gateway that
carries the call say it is; each request is checked as from a client the backend does not trust,
an agent's name and a run's id given, a project absolute, before the `Backend` gets it.
`descriptors()` gives the schema with its comments, for a backend that registers it where they are
read, such as fleet's gateway, which makes a client of it for each box. `agentMessage` and
`agentJson` turn a description into an `Agent` and back, for a backend that serves the services
otherwise.

## Transports

Any Connect transport carries the calls:

- `rpcTransport({ socket, path? })`: Connect's protocol, in protobuf's binary form, over HTTP/2 on
  a Unix socket, the calls below `path`, such as `/services/arun` on a gateway that carries them to
  the backend, as the `arun` command uses it;
- `createRouterTransport(routes(...))`, of `@connectrpc/connect`: a backend's routes in the
  caller's process, as the backend itself is to a caller beside it;
- any other, such as one over TCP, or one whose interceptors add headers.

For the `arun` command, the backend is at `$ARUN_RPC_SOCKET`, its calls below `$ARUN_RPC_PATH`
(`defaultRpcPlace`), or where its config file says (see
[The config file](client.md#the-config-file)).

## The fleet adaptor

The **fleet** adaptor is the rpc adaptor, its transport fleet's to its service `arun`
(`FLEET_SERVICE`), which fleet's gateway serves for the agents registered with it:
`createFleetAdaptor({ project })`, of `@sleepymug/arun/rpc`, which the `arun` command has as
`fleet`. arun names no socket nor path of fleet's: fleet's `@sleepymug/fleet-service-client` gives
the transport, `serviceTransport("arun")`, which finds the service itself, in a box of fleet's
through the box's services socket, elsewhere at fleet's gateway's address, and which the backend
learns the caller from. It is an optional dependency of arun's, loaded as the adaptor is first
used: without it, arun runs on its other adaptors, and the fleet adaptor's verbs fail, saying so.
