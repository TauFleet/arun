/**
 * `@sleepymug/arun/rpc`: the rpc adaptor (docs/spec/rpc.md), agents of a
 * backend that serves `arun.v1.Agents` and `arun.v1.Runs` over Connect: the
 * adaptor for a client, over a transport, the fleet adaptor, over fleet's, and
 * the routes for a backend; and the schema, generated, with its comments, for
 * a backend that registers it.
 */
export {createRpcAdaptor, type RpcOptions} from './adaptor.js';
export {agentMessage, agentJson} from './convert.js';
export {createFleetAdaptor, FLEET_SERVICE, type FleetOptions} from './fleet.js';
export {type Backend, routes} from './routes.js';
export {defaultRpcPlace, type RpcPlace, rpcTransport} from './transport.js';
export {Agents} from '../gen/arun/v1/agents_pb.js';
export {Runs} from '../gen/arun/v1/runs_pb.js';
export {descriptors} from '../gen/descriptors.js';
