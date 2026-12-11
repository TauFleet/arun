import type {Transport} from '@connectrpc/connect';
import type {Adaptor} from '../client/adaptor.js';
import {createRpcAdaptor} from './adaptor.js';

/**
 * The fleet adaptor (docs/spec/rpc.md#the-fleet-adaptor): the rpc adaptor, its
 * transport fleet's to its gateway's service `arun`, as fleet finds it, in a
 * box of fleet's or as a client of fleet's gateway. arun names no socket nor
 * path of fleet's: fleet's `@sleepymug/fleet-service-client` gives the
 * transport, loaded as the adaptor is first used, so that arun runs without
 * fleet, and fails this adaptor's verbs alone.
 */

/** The fleet service that serves arun's API. */
export const FLEET_SERVICE = 'arun';

/** The fleet package that gives the transport. */
const FLEET_CLIENT = '@sleepymug/fleet-service-client';

/** What arun uses of {@link FLEET_CLIENT}. */
interface FleetClient {
  serviceTransport(name: string): Transport;
}

/** What the fleet adaptor tells the backend. */
export interface FleetOptions {
  /**
   * The caller's folder, absolute, such as its working directory, which the
   * backend may use, as for where it lists the run.
   */
  readonly project?: string;
}

/** The fleet adaptor, over fleet's transport to its service `arun`. */
export function createFleetAdaptor({project}: FleetOptions = {}): Adaptor {
  let made: Promise<Adaptor> | undefined;
  const adaptor = (): Promise<Adaptor> => {
    made ??= (async () => {
      let fleet: FleetClient;
      try {
        fleet = (await import(FLEET_CLIENT)) as FleetClient;
      } catch (error) {
        made = undefined;
        throw new Error(
          `the fleet adaptor needs ${FLEET_CLIENT}, which is not installed beside arun`,
          {cause: error},
        );
      }
      return createRpcAdaptor({
        transport: fleet.serviceTransport(FLEET_SERVICE),
        ...(project === undefined ? {} : {project}),
      });
    })();
    return made;
  };
  return {
    agents: async signal => (await adaptor()).agents(signal),
    describe: async (name, signal) => (await adaptor()).describe(name, signal),
    submit: async (job, signal) => (await adaptor()).submit(job, signal),
    status: async (id, signal) => (await adaptor()).status(id, signal),
    result: async (...args) => (await adaptor()).result(...args),
    trace: async (id, signal) => (await adaptor()).trace(id, signal),
    release: async id => (await adaptor()).release(id),
    runs: async signal => (await adaptor()).runs(signal),
  };
}
