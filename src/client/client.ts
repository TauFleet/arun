import path from 'node:path';
import {resolveCall} from '../api/call.js';
import {checkReportTargets} from '../api/forms.js';
import type {
  Agent,
  Call,
  CallFile,
  CallPaths,
  ListedRun,
  Outcome,
  ResolvedCall,
  Status,
  Targets,
  Trace,
} from '../api/model.js';
import {checkInputs, checkTargets, kindAt} from '../api/paths.js';
import {messageOf} from '../api/util.js';
import type {Adaptor} from './adaptor.js';

/**
 * The client (docs/spec/client.md): it lists and describes the agents of a
 * backend, checks a caller's call of one where the caller is, against the
 * agent's description and the caller's paths, and hands the run to an
 * adaptor, which carries it to its backend and puts what comes back at the
 * caller's paths. Every adaptor is injected; none is loaded by name.
 */

/** What a client is built on: its adaptors. */
export interface ClientOptions {
  /** The adaptors a run may go through, by name. */
  readonly adaptors: {readonly [name: string]: Adaptor};
  /**
   * The adaptor a verb goes through when it names none; by default the first.
   */
  readonly adaptor?: string;
}

/** What may stop a verb that does not end at once. */
export interface AbortOptions {
  /** Aborting it stops the verb, which throws its reason. */
  readonly signal?: AbortSignal;
}

/** Which backend a verb asks. */
export interface AdaptorOptions extends AbortOptions {
  /** The adaptor to the backend, by name. */
  readonly adaptor?: string;
}

/** How a call is checked. */
export interface CheckOptions extends AdaptorOptions {
  /** What the call's paths are relative to; by default `process.cwd()`. */
  readonly cwd?: string;
}

/** Where a run's result is put (docs/spec/calls.md#later-results). */
export interface ResultOptions extends AbortOptions {
  /**
   * The caller's path of each `out` and `replace` file whose output it wants,
   * by the file's name, relative to `cwd`; by default those the run holds, its
   * call's.
   */
  readonly targets?: {readonly [name: string]: string};
  /** What `targets` are relative to; by default `process.cwd()`. */
  readonly cwd?: string;
}

/** How a run is started, finished and released, at once. */
export interface RunOptions extends CheckOptions {
  /**
   * Given the run's trace once it finished, before it is released; what it
   * throws, the run throws, released.
   */
  readonly trace?: (trace: Trace) => void | Promise<void>;
}

/**
 * A run's result, as the client put its outputs at the caller's paths: how it
 * ended, and its number, as the run's status counts them, from 1.
 */
export interface Result extends Outcome {
  readonly result: number;
}

/**
 * A run the client started, as {@link Client.start} and {@link Client.hydrate}
 * give it, until it is released; then each of its verbs throws.
 */
export interface Run {
  /**
   * Its id, `<adaptor>:<the adaptor's id>`, all another process needs of it,
   * which {@link Client.hydrate} gives it again from.
   */
  readonly id: string;
  /**
   * Where it is, at once: running, or ended, with its latest result's number
   * and how that result ended.
   */
  status(options?: AbortOptions): Promise<Status>;
  /**
   * Put the outputs of its latest result at `options.targets`, those alone,
   * and give the result, at once. Throws while it has no result yet, and,
   * putting nothing, for targets that do not lie in a directory that exists,
   * or that the result gives nothing back for, when the run succeeded. The run
   * is kept: asking again gives the latest result, which need not be the same,
   * and puts its outputs again.
   */
  result(options?: ResultOptions): Promise<Result>;
  /**
   * What its agent did so far, in its backend's format, for a person to look
   * into.
   */
  trace(options?: AbortOptions): Promise<Trace>;
  /**
   * Wait for it to have a result, asking its status until it has ended, then
   * give its result, as {@link Run.result} does: the client's own verb, made of
   * the two. Aborting stops the waiting, not the run.
   */
  finish(options?: ResultOptions): Promise<Result>;
  /** Drop it on its backend, stopping it if it has not ended. */
  release(): Promise<void>;
}

/** The client, as {@link createClient} gives it. */
export interface Client {
  /** Every agent the backend runs, described. */
  agents(options?: AdaptorOptions): Promise<readonly Agent[]>;
  /**
   * The agent `name`, described: what a call of it takes.
   * @throws when the backend runs no agent of that name.
   */
  describe(name: string, options?: AdaptorOptions): Promise<Agent>;
  /**
   * `call` of the agent `name`, resolved against its description and its paths
   * against `cwd`, checked as a run's is when it starts (docs/spec/paths.md),
   * without starting it. Throws, listing every problem.
   */
  check(
    name: string,
    call: Call,
    options?: CheckOptions,
  ): Promise<ResolvedCall>;
  /**
   * Check a run of the agent `name` for `call`, which may leave out the paths
   * of `out` files, and hand it to an adaptor.
   * @returns the run, holding the targets the call gave.
   * @throws when the run cannot start: the call does not fit the agent, or the
   *     backend refuses it.
   */
  start(name: string, call: Call, options?: CheckOptions): Promise<Run>;
  /**
   * The run of `id` made again, from its id alone, holding no targets: started
   * by this client or another, in this process or another. Throws for an id
   * that names no adaptor of the client's; whether the backend knows the run,
   * its verbs find out.
   */
  hydrate(id: string): Run;
  /**
   * Start a run, finish it, give its trace to `options.trace`, if asked, then
   * release it, and give its result. Once it started, whatever stops it,
   * aborting included, releases it.
   */
  run(name: string, call: Call, options?: RunOptions): Promise<Result>;
  /**
   * Every run the backend knows, until it is released, each by its id, as
   * {@link Client.hydrate} takes it.
   */
  runs(options?: AdaptorOptions): Promise<readonly ListedRun[]>;
}

/**
 * Wait `ms`; aborting `signal` rejects with its reason, as the rest of the
 * client does.
 */
function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) return reject(signal.reason);
    const stop = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, {once: true});
  });
}

/**
 * `targets`, as a caller gives them, each path resolved against `cwd`. Throws
 * for an empty path, as a call does.
 */
function targetsOf(
  targets: {readonly [name: string]: string},
  cwd: string,
): Targets {
  const empty = Object.keys(targets).filter(name => targets[name] === '');
  if (empty.length > 0) {
    throw new Error(`${empty.join(', ')}: a path cannot be empty`);
  }
  return Object.fromEntries(
    Object.entries(targets).map(([name, file]) => [
      name,
      path.resolve(cwd, file),
    ]),
  );
}

/**
 * The first pause between asking a run's status, in milliseconds, which doubles
 * each time, up to {@link MOST_PAUSE}.
 */
const FIRST_PAUSE = 100;
const MOST_PAUSE = 2000;

/** A client of `options.adaptors`. */
export function createClient(options: ClientOptions): Client {
  const {adaptors} = options;
  const fallback = options.adaptor ?? Object.keys(adaptors)[0];
  if (fallback === undefined) throw new Error('a client needs an adaptor');
  const adaptorNamed = (name: string): Adaptor => {
    const adaptor = adaptors[name];
    if (adaptor === undefined) {
      throw new Error(
        `no adaptor ${JSON.stringify(name)}; there are ${Object.keys(adaptors).join(', ')}`,
      );
    }
    return adaptor;
  };
  adaptorNamed(fallback);

  /**
   * The run `their` of the adaptor `name`, by its id, `id`, holding `held`, the
   * targets its call gave.
   */
  const runOf = (
    id: string,
    name: string,
    their: string,
    held: Targets,
  ): Run => {
    const adaptor = adaptorNamed(name);
    const run: Run = {
      id,
      async status({signal} = {}) {
        signal?.throwIfAborted();
        return adaptor.status(their, signal);
      },
      async result({targets, cwd = process.cwd(), signal} = {}) {
        signal?.throwIfAborted();
        const at = targets === undefined ? held : targetsOf(targets, cwd);
        checkTargets(at);
        const {result, report} = await adaptor.result(their, at, signal);
        // The adaptor checked what the backend gave back; this checks the
        // adaptor.
        try {
          checkReportTargets(report, at);
        } catch (error) {
          return {
            result,
            ok: false,
            text: report.text,
            failure: `the adaptor ${name} broke the protocol: ${messageOf(error)}`,
          };
        }
        const {ok, text, failure} = report;
        return failure === undefined
          ? {result, ok, text}
          : {result, ok, text, failure};
      },
      async trace({signal} = {}) {
        signal?.throwIfAborted();
        return adaptor.trace(their, signal);
      },
      async finish(options = {}) {
        for (
          let pause = FIRST_PAUSE;
          (await run.status(options)).state !== 'ended';
          pause = Math.min(pause * 2, MOST_PAUSE)
        ) {
          await sleep(pause, options.signal);
        }
        return run.result(options);
      },
      release: () => adaptor.release(their),
    };
    return run;
  };

  /** The agent `agent`, described by the backend of the adaptor `name`. */
  const describe = async (
    agent: string,
    name: string,
    signal: AbortSignal | undefined,
  ): Promise<Agent> => {
    signal?.throwIfAborted();
    return adaptorNamed(name).describe(agent, signal);
  };

  /** `call` of `agent` resolved against its description, as a run checks it. */
  const resolve = (
    agent: Agent,
    call: Call,
    cwd = process.cwd(),
    later = false,
  ): ResolvedCall => {
    const resolved = resolveCall(agent, call, cwd, {later});
    checkInputs(resolved);
    return resolved;
  };

  /**
   * Start a run of the agent `agent` for `call`, which, `later`, may leave out
   * the paths of `out` files.
   */
  const begin = async (
    agent: string,
    call: Call,
    {cwd, adaptor: name = fallback, signal}: CheckOptions,
    later: boolean,
  ): Promise<Run> => {
    const adaptor = adaptorNamed(name);
    const resolved = resolve(
      await describe(agent, name, signal),
      call,
      cwd,
      later,
    );
    const files: Record<string, CallFile> = {};
    const inputs: Record<string, CallPaths> = {};
    const targets: Record<string, string> = {};
    for (const [file, given] of Object.entries(resolved.files)) {
      const from = resolved.paths[file];
      if (given.mode !== 'in' && from !== undefined) {
        targets[file] = from as string;
      }
      if (given.mode === 'out') {
        files[file] = given;
        continue;
      }
      files[file] = {
        ...given,
        kind: typeof from === 'string' ? kindAt(from) : 'dir',
      };
      inputs[file] = from as CallPaths;
    }
    const their = await adaptor.submit(
      {agent, envelope: {files, args: resolved.args}, inputs},
      signal,
    );
    return runOf(`${name}:${their}`, name, their, targets);
  };

  const client: Client = {
    async agents({adaptor = fallback, signal} = {}) {
      signal?.throwIfAborted();
      return adaptorNamed(adaptor).agents(signal);
    },
    describe: (agent, {adaptor = fallback, signal} = {}) =>
      describe(agent, adaptor, signal),
    async check(agent, call, {cwd, adaptor = fallback, signal} = {}) {
      return resolve(await describe(agent, adaptor, signal), call, cwd);
    },
    start: (agent, call, options = {}) => begin(agent, call, options, true),
    hydrate(id) {
      const at = id.indexOf(':');
      if (at <= 0) {
        throw new Error(`no run ${id}: a run's id is <adaptor>:<its id>`);
      }
      return runOf(id, id.slice(0, at), id.slice(at + 1), {});
    },
    async run(agent, call, {trace, ...options} = {}) {
      const run = await begin(agent, call, options, false);
      let result: Result;
      try {
        result = await run.finish(options);
        if (trace !== undefined) await trace(await run.trace(options));
      } catch (error) {
        try {
          await run.release();
        } catch (releasing) {
          throw new AggregateError(
            [error, releasing],
            `the run ${run.id} failed, and could not be released: ${messageOf(releasing)}`,
          );
        }
        throw error;
      }
      await run.release();
      return result;
    },
    async runs({adaptor = fallback, signal} = {}) {
      signal?.throwIfAborted();
      return (await adaptorNamed(adaptor).runs(signal)).map(run => ({
        ...run,
        id: `${adaptor}:${run.id}`,
      }));
    },
  };
  return client;
}
