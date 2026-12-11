/**
 * `@sleepymug/arun`: the client (docs/spec/client.md). It lists and describes
 * the agents of a backend, checks a call of one where the caller is, and hands
 * the run to an adaptor, which carries it to the backend and puts what comes
 * back at the caller's paths; and the default client, which the `arun` command
 * runs on.
 */
export * from './client/index.js';
export * from './setup/index.js';
export {
  createLoopbackAdaptor,
  type LoopbackAgent,
  type LoopbackOptions,
  type LoopbackRun,
} from './adaptors/index.js';
export {
  type Agent,
  type Call,
  type CallFile,
  type CallPaths,
  type Envelope,
  type FileDeclaration,
  type GivenFile,
  type Job,
  type Json,
  type Kind,
  type ListedRun,
  type Mode,
  type Numbered,
  type Outcome,
  readCall,
  type Report,
  type ResolvedCall,
  type Status,
  type Targets,
  type Trace,
} from './api/index.js';
