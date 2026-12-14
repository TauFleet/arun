import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

/**
 * Which modules each module may import (docs/spec/protocol.md#modules): the
 * API none; the adaptor, the backend's helpers and the transfer helpers the API
 * alone, none of them another, so that neither a client nor a backend knows how
 * files move; the tar codec the transfer helpers too; and the adaptors built
 * in, any of those, the rpc adaptor its generated code too; and the router
 * the API and the rpc adaptor's.
 */
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  api: [],
  adaptor: ['api'],
  backend: ['api'],
  transfer: ['api'],
  'wire-tar': ['api', 'transfer'],
  loopback: ['api', 'adaptor', 'backend', 'transfer', 'wire-tar'],
  rpc: ['api', 'adaptor', 'backend', 'transfer', 'wire-tar', 'gen'],
  router: ['api', 'rpc'],
};

test('each module imports only what it may', () => {
  // The sources, from the tests built into dist/.
  const src = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'src',
  );
  const problems: string[] = [];
  for (const [module, allowed] of Object.entries(ALLOWED)) {
    for (const file of readdirSync(path.join(src, module)).filter(
      name => name.endsWith('.ts') && !name.endsWith('.test.ts'),
    )) {
      const text = readFileSync(path.join(src, module, file), 'utf8');
      for (const [, specifier] of text.matchAll(
        /^(?:import|export)[^;]*? from '(\.\.?\/[^']+)';$/gmu,
      )) {
        const [top] = path
          .relative(src, path.resolve(src, module, specifier as string))
          .split(path.sep);
        if (top !== module && !allowed.includes(top as string)) {
          problems.push(`${module}/${file} imports ${specifier}`);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});
