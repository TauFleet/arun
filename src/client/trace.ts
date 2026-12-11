import type {Trace} from '../api/model.js';

/**
 * A trace as the `arun` command writes it
 * (docs/spec/client.md#the-arun-command): a line of JSON, `{"format": …}`,
 * then each event, a line of JSON each.
 */
export function traceLines(trace: Trace): string {
  return [{format: trace.format}, ...trace.events]
    .map(line => `${JSON.stringify(line)}\n`)
    .join('');
}
