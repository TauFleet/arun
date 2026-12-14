/**
 * `@sleepymug/arun/router`: the router (docs/spec/router.md), a backend in
 * front of named upstreams, each a backend that serves `arun.v1`, as the
 * routes of `@sleepymug/arun/rpc` serve it.
 */
export {router, type Upstream} from './router.js';
