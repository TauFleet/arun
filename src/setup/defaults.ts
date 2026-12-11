import path from 'node:path';
import type {Adaptor} from '../client/adaptor.js';
import {type Client, createClient} from '../client/client.js';
import {
  createFleetAdaptor,
  createRpcAdaptor,
  defaultRpcPlace,
  rpcTransport,
} from '../rpc/index.js';
import {type Config, configFile, loadConfig} from './config.js';

/**
 * The default client (docs/spec/client.md#the-default-client): the client the
 * `arun` command runs on, its adaptors, and the one a verb goes through, each
 * as the environment and the config file say, or the defaults.
 */

/** An environment, such as `process.env`. */
export interface Env {
  readonly [name: string]: string | undefined;
}

/**
 * The adaptors built into arun, each made here, none loaded by name: `fleet`,
 * at fleet's service `arun`, as fleet finds it; and `rpc`, at the backend's
 * socket and path, `$ARUN_RPC_SOCKET` and `$ARUN_RPC_PATH`, or the config's;
 * each telling the backend the caller's folder, `cwd`.
 */
export function defaultAdaptors(
  env: Env,
  cwd: string,
  config: Config = {adaptors: {}},
): {readonly [name: string]: Adaptor} {
  const place = defaultRpcPlace(env) ?? config.adaptors.rpc;
  return {
    fleet: createFleetAdaptor({project: path.resolve(cwd)}),
    rpc:
      place === undefined
        ? nowhere
        : createRpcAdaptor({
            transport: rpcTransport(place),
            project: path.resolve(cwd),
          }),
  };
}

/** The rpc adaptor when nothing names where its backend is. */
const nowhere: Adaptor = (() => {
  const fail = (): Promise<never> =>
    Promise.reject(
      new Error(
        'the rpc adaptor has no backend: set $ARUN_RPC_SOCKET, or adaptors.rpc.socket in the config',
      ),
    );
  return {
    agents: fail,
    describe: fail,
    submit: fail,
    status: fail,
    result: fail,
    trace: fail,
    release: fail,
    runs: fail,
  };
})();

/**
 * What the default client is made of, each by default as the command has it.
 */
export interface DefaultClientOptions {
  /**
   * The adaptor a verb goes through; by default `$ARUN_ADAPTOR`, or the
   * config's, or `fleet`.
   */
  readonly adaptor?: string;
  /**
   * The caller's folder, the backend's project; by default `process.cwd()`.
   */
  readonly cwd?: string;
  /** The environment; by default `process.env`. */
  readonly env?: Env;
  /** The adaptors, by name; by default {@link defaultAdaptors}. */
  readonly adaptors?: {readonly [name: string]: Adaptor};
}

/** The default client, and the adaptor its verbs go through by default. */
export interface DefaultClient extends Client {
  /** The adaptor a verb goes through when it names none. */
  readonly adaptor: string;
}

/**
 * The client the `arun` command runs on, as the environment and the config
 * file say: its config read from `$ARUN_CONFIG`, or `arun/config.yaml` in
 * `$XDG_CONFIG_HOME`, or in `~/.config`, which fails, saying where and why, for
 * one that is not one.
 */
export async function defaultClient({
  adaptor,
  cwd = process.cwd(),
  env = process.env,
  adaptors,
}: DefaultClientOptions = {}): Promise<DefaultClient> {
  const config = await loadConfig(configFile(env));
  const chosen = adaptor ?? env.ARUN_ADAPTOR ?? config.adaptor ?? 'fleet';
  const client = createClient({
    adaptors: adaptors ?? defaultAdaptors(env, cwd, config),
    adaptor: chosen,
  });
  return {...client, adaptor: chosen};
}
