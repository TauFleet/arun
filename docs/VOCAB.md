# Vocabulary

The names arun gives things, and what each means. [ARUN.md](../ARUN.md), the
[spec](spec/index.md) and the code use these, and no others.

## An agent

| Name | What it is |
|---|---|
| **agent** | What a backend runs for a call, by its name: a model on a prompt, a program, or a service of its own, as the backend makes it. |
| **name** | What a call names an agent by, one agent's of a backend: letters, digits, `.`, `_` and `-`, starting with a letter or a digit. |
| **description** | What a backend says of an agent: its name, what it does, its files and its args' schema, as JSON; an `Agent` in the code. |
| **file** | A file or a directory of the caller's that an agent takes, by its **name**, which the description declares, with its mode, its kind and a description. A file of kind `dir` is a directory: file as Unix means it. Files do not nest. |
| **mode** | What the agent does with a file: `in`, reads it; `out`, leaves something there; `replace`, starts from what is there and leaves what replaces it. |
| **kind** | What a file is: `file` or `dir`; a file declared without one may be either. |
| **args** | The JSON a run takes beside its files: an object, nesting to any depth. **An arg** is one of its properties. |
| **schema** | `args` in a description: a JSON Schema (draft 2020-12) that a call's args fit. |

## A run

| Name | What it is |
|---|---|
| **runtime** | What runs an agent for a caller: a client, with its adaptor, and a backend, together. |
| **caller** | Who calls an agent: a person, a program, or another agent. |
| **run** | One run of an agent, for one call. |
| **call** | What a caller gives a run: a path for each file, extra files, and the args. |
| **extra file** | A file a call gives the agent that its description does not declare, with its mode, and its kind if any, which the args name. |
| **path** | Where the caller has a file, relative to its working directory or absolute. |
| **place** | Where the agent sees a file, which the backend chooses, keeping the base name of the file's path. |
| **placeholder** | `${name}` or `${a.b}`, in a string of the args, which **expanding** replaces: a file by its place, an arg by its value, expanded. |
| **scope** | What a call's placeholders name, each by its first name: its files and its args, one name naming one thing. |
| **escaped** | A placeholder preceded by `$`: expanding drops one `$` from each run of `$` before a `{`, so `$${name}` is a literal `${name}`, which an agent passes on to a run it makes. |
| **result** | How a run ended: whether it succeeded, its final text, and why it failed, if it did; numbered, from 1, a later one the next number. |
| **trace** | What a run's agent did, so far, in a format its backend names, for a person looking into the run: no result, and nothing relies on it. |
| **outputs** | What a run leaves at its `out` and `replace` files' places, which the caller's paths hold once it succeeds. |
| **targets** | The caller's paths of a run's `out` and `replace` files, by name, where its outputs go: its call's, or, for a **later result**, those given whoever asks for it. |
| **archive** | A call or a result as a tar file, one way to carry it: its JSON, then each file's content under its name. |

## The runtime

| Name | What it is |
|---|---|
| **client** | What calls agents where the caller is, the `arun` command or the client SDK: it lists and describes a backend's agents, checks a call and its paths, and hands the run to an adaptor. |
| **default client** | The client the `arun` command runs on, `defaultClient()`: the adaptors built into arun, and the one a verb goes through, as the environment and the config file say. |
| **adaptor** | The part of the client that talks to one backend, given to it by name: it asks for the backend's agents, packages a run, carries it, checks what comes back, and puts the outputs at the targets. |
| **rpc adaptor** | An adaptor built in: agents of a backend that serves `arun.v1` over Connect. |
| **fleet adaptor** | An adaptor built in: the rpc adaptor, over the transport fleet gives to its service `arun`, which fleet finds, in a box of its or at its gateway's address. |
| **loopback adaptor** | An adaptor built in: a backend of its own, in the client's process, running agents given to it as functions. |
| **transport** | What carries the rpc adaptor's calls to the backend, and their answers back: Connect's over a socket, a backend's routes in its process, or another, such as a gateway's. |
| **backend** | What runs agents, wherever it is, and serves arun's API for them: its own, or, as a gateway, those of the backends behind it. |
| **job** | A run as the client hands it to its adaptor: its agent's name, its envelope, and the paths of its inputs. |
| **envelope** | A call, checked, without the caller's paths: each file's mode, base name and kind, and the args. |
| **report** | How a run ended, and the kind of each output it gives back. |
| **status** | Where a run is: running, until it has a result; then ended, with its latest result's number and how it ended. |
| **listed run** | A run as its backend lists it: its id, its agent's name, and its status. |
| **agents**, **describe** | A backend's agents, the whole contract of them: every agent it runs, described; the agent of a name, described. |
| **submit**, **status**, **result**, **trace**, **release**, **runs** | A run's life, the whole contract of a run, of an adaptor and its backend, none of which waits: hand it over; where it is; have its latest result put at the targets, as often as asked, refused till it has one; what its agent did so far; drop it, stopping it if it has not ended; every run the backend knows. |
| **admit**, **place**, **collect** | What every backend does alike, with `@sleepymug/arun/backend`: check a call against its agent's description; check its files once placed, and expand its args; and give back the run's report, and where each output is. |
| **finish** | The client's verb, a run's in the SDK, and the `arun` command's: its status, asked again, a longer pause each time, until it has ended, then its result; no adaptor or backend sees it. |
| **content** | A file or a directory as a stream of entries, which the transfer helpers read, check and make: an input's, or an output's. |
| **hydrate** | The client's verb: a run made again from its id alone, in any process, holding no targets. |
| **pair** | How the `arun` command takes a call's declared files and top-level args: `name=value`, a path or a string, and `name:=json`, any JSON; the rest of a call it takes as JSON. |
| **exec** | The `arun` command's verb: run a program, such as a script written for the task at hand, with `node`, its imports of `@sleepymug/arun` finding the command's own. |
