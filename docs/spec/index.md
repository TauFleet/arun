# arun's API

**arun** calls agents with files and JSON. An **agent** is whatever a **backend** runs by a
**name**, which its **description** says what a call of it takes: **files**, the caller's files and
directories, each saying whether the agent reads it, writes it, or both; and **args**, JSON that a
JSON Schema describes. A run gives back whether it succeeded, the agent's final text, and, if it
succeeded, what the agent left at the files it writes.

How an agent is made, and how it runs, is its backend's: a model on a prompt, a program, or a
service of its own. arun's API is what a caller relies on of any of them: a **client**, where the
caller is, lists and describes a backend's agents, checks a call of one against its description
and the caller's paths, and hands the run to an **adaptor**, which carries it to the backend, and
puts what comes back at the caller's paths (see [Protocol](protocol.md)).

[VOCAB.md](../VOCAB.md) names what this spec speaks of. This spec is the reference:

- An agent:
  - [Agents](agents.md): its description, and the agents a backend lists.
- A run:
  - [Calls](calls.md): what a run takes: a path for each file, extra files, and the args; and a
    call passed on.
  - [Placeholders](placeholders.md): `${...}` in the args, and what each becomes.
  - [Results](results.md): what a run gives back, and when it fails.
  - [Paths](paths.md): what a runtime promises of the caller's paths.
- The runtime:
  - [Protocol](protocol.md): the client, its adaptors, and the backend; what is modelled between
    them, a run's life, its trace, and the modules of `@sleepymug/arun`.
  - [Backend](backend.md): what a backend needs to check what it is sent, and what it sends back.
  - [The rpc adaptor](rpc.md): agents of a backend that serves `arun.v1` over Connect, and the
    transports that carry its calls.
  - [The router](router.md): a backend in front of others, its upstreams, by name: their agents
    as one catalog, and each run carried to the upstream it is for, its id `<upstream>/<id>`.
  - [Serialization](serialization.md): a run's call and result as tar archives, one way to carry
    them.
