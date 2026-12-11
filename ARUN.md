# Calling agents with arun

An **agent** is something a **backend** runs for a **caller**, a person, a program or another agent:
it does a task with the files and the JSON it is given, and gives back what it made. Each has a
**name**, and a **description** of what it takes. This says how to find agents, call one, and what
a run of one promises.

## Finding one

`arun agents` lists the agents you can call, a line each: its name, and what it does. `arun usage
<agent>` shows how to call one; `arun describe <agent>` prints its whole description, as JSON:

```json
{
  "name": "plan-trip",
  "description": "Plan a trip for a group, and write its itinerary.",
  "files": {
    "wishes": { "kind": "file", "mode": "in", "description": "What the group likes and avoids." },
    "trip": { "kind": "dir", "mode": "replace", "description": "The trip's bookings." },
    "itinerary": { "kind": "file", "mode": "out", "description": "The plan, day by day." }
  },
  "args": {
    "type": "object",
    "properties": {
      "cities": { "type": "array", "items": { "type": "string" }, "description": "Where to go, in order." },
      "travelers": { "type": "array", "items": { "type": "string" }, "description": "Who goes, and from where." }
    },
    "required": ["cities", "travelers"]
  }
}
```

- **Files** are your files and directories the agent works with, each by name, with its `mode`:
  `in`, the agent reads it; `out`, it leaves one there; `replace`, it starts from it and leaves what
  replaces it. Its `kind` is `file` or `dir`, or, without one, either.
- **Args** are JSON that fits `args`, a JSON Schema (draft 2020-12) of an object.

## A call

A **call** gives a path of yours for each file, and the args:

```json
{
  "files": { "wishes": "wishes.md", "trip": "portugal", "itinerary": "itinerary.md" },
  "args": {
    "cities": ["Lisbon", "Porto"],
    "travelers": ["Ana, from Madrid", "Ben, from Toronto, who booked his flight: ${trip}/ben.pdf"]
  }
}
```

- A relative path is your working directory's. An `out` file's directory must exist.
- An `in` file may be given a list of paths, which the agent sees as one directory holding each
  under its base name. Files do not nest.
- **Extra files**, which the description does not declare, are given with their mode, and
  optionally their kind, as `"notes": {"mode": "in", "path": "notes.md"}`, for the args to name.
- The agent sees none of your paths: it sees each file at its **place**, which its backend chooses.
  So an arg names a file only by a **placeholder**: `${trip}` becomes the place of the file `trip`,
  and `${trip}/ben.pdf` a path in it. `${cities}` becomes that arg's value, a string as it is,
  anything else as JSON, and `${a.b}` the value at `b` in an object arg `a`. A run of `$` before a
  `{` loses one, so `$${trip}` is a literal `${trip}`, and any other `${` is refused.

## A run

- **It succeeds** if the agent finishes on its own, neither stopped nor failing, and leaves a file
  or a directory, as declared, at each `out` and `replace` file's place. Your paths then hold what
  it left, which replaces what was there whole: what the agent removed from a directory is gone
  there too.
- **You get** whether it succeeded, why if not, and the agent's final text. Success says the agent
  finished, not that it did well: an agent that must say so does it in its outputs or its text.
  Beside them, the run has a **trace**, what its agent did, as its backend records it, for a person
  looking into the run: nothing may rely on what it holds.
- **Its effects** are its final text, its `out` and `replace` files, and what it did through what
  its backend gives it, such as a service it reaches, which takes effect when done, and stays if
  the run fails. The agent learns of you only what the call gives it, and cannot ask you anything.

Whether a file is yours or a copy is the backend's, so rely on nothing that sets them apart:
whether your later changes reach the agent, what an `out` holds at first, and what a failed run
leaves at your paths.

## Running one

`arun run` runs one, given its name and its call as pairs: `name=value`, a declared file's path or
a string arg; `name:=json`, any JSON; a declared `in` file named again, a list of paths. It prints
the result as JSON, `{result, ok, text, failure}`, and exits with 0 only when the run succeeded:

```sh
arun run plan-trip wishes=wishes.md trip=portugal itinerary=itinerary.md \
    cities:='["Lisbon", "Porto"]' travelers:='["Ana, from Madrid", "Ben, who booked his flight: ${trip}/ben.pdf"]'
```

Extra files, or anything else of a call, go as its JSON, `--call-json '<call>'`. Several go at
once as several `arun run`s, `arun run … & arun run … & wait`, or with `arun start`, which starts a
run and prints its id, for `arun finish <id>`, which takes where the outputs go as pairs, `arun
finish <id> itinerary=itinerary.md`; `arun runs` lists the runs started, and `arun --help` says the
rest.

More than that, several runs, runs that depend on one another, or calls made from data, is a
script's, on the SDK, written for the task at hand and run with `arun exec`, where it imports
`@sleepymug/arun` wherever it is:

```sh
cat > trips.mts <<'EOF'
import { defaultClient } from "@sleepymug/arun";

const arun = await defaultClient();
const results = await Promise.all(
  ["Lisbon", "Porto"].map(city =>
    arun.run("plan-trip", {
      files: { wishes: "wishes.md", trip: city.toLowerCase(), itinerary: `${city}.md` },
      args: { cities: [city], travelers: ["Ana", "Ben"] },
    }),
  ),
);
console.log(results);
EOF
arun exec trips.mts
```
