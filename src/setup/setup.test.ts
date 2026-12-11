import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {createServer, type ServerHttp2Session} from 'node:http2';
import os from 'node:os';
import path from 'node:path';
import {after, test} from 'node:test';
import {Code, ConnectError} from '@connectrpc/connect';
import {connectNodeAdapter} from '@connectrpc/connect-node';
import {createLoopbackAdaptor} from '../adaptors/loopback.js';
import type {Agent, ListedRun, Status, Trace} from '../api/model.js';
import type {Adaptor} from '../client/adaptor.js';
import {type Backend, routes} from '../rpc/index.js';
import {
  configFile,
  defaultAdaptors,
  defaultClient,
  loadConfig,
} from './index.js';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'arun-setup-'));
after(() => rmSync(tmp, {recursive: true, force: true}));

/** A folder of the test's, made fresh, with `config` as its config file. */
function home(name: string, config: string): string {
  const root = path.join(tmp, name);
  mkdirSync(root, {recursive: true});
  writeFileSync(path.join(root, 'config.yaml'), config);
  return root;
}

/** The config file of `root`. */
function configOf(root: string): string {
  return path.join(root, 'config.yaml');
}

/**
 * A backend of a single agent, `name`, which takes no files, whose runs end at
 * once, and which records what it is told.
 */
class FakeBackend implements Backend {
  /** The project each submit was told, in order. */
  readonly projects: Array<string | undefined> = [];
  readonly released: string[] = [];

  constructor(private readonly agent: Agent) {}

  async agents(): Promise<readonly Agent[]> {
    return [this.agent];
  }

  async describe(name: string): Promise<Agent> {
    if (name !== this.agent.name) {
      throw new ConnectError(`no agent ${name}`, Code.NotFound);
    }
    return this.agent;
  }

  async submit(
    call: AsyncIterable<Uint8Array>,
    start: {readonly agent: string; readonly project?: string},
  ): Promise<string> {
    let size = 0;
    for await (const chunk of call) {
      size += chunk.length;
    }
    assert.ok(size > 0);
    this.projects.push(start.project);
    return `run-${this.projects.length}`;
  }

  async status(): Promise<Status> {
    return {state: 'ended', result: 1, ok: true};
  }

  async result(): Promise<never> {
    throw new ConnectError('no result here', Code.FailedPrecondition);
  }

  async trace(): Promise<Trace> {
    return {format: 'fake', events: []};
  }

  async release(id: string): Promise<void> {
    this.released.push(id);
  }

  async runs(): Promise<readonly ListedRun[]> {
    return [];
  }
}

/**
 * `backend`'s routes served on `socket`, below `prefix`, if any, closed after
 * the tests.
 */
async function serve(
  backend: Backend,
  socket: string,
  prefix?: string,
): Promise<void> {
  const server = createServer(
    connectNodeAdapter({
      routes: routes(() => backend),
      ...(prefix === undefined ? {} : {requestPathPrefix: prefix}),
    }),
  );
  const sessions = new Set<ServerHttp2Session>();
  server.on('session', session => {
    sessions.add(session);
    session.once('close', () => sessions.delete(session));
  });
  await new Promise<void>(resolve => server.listen(socket, resolve));
  after(
    () =>
      new Promise<void>(resolve => {
        // Its clients' sessions too, which Node 22's close waits for.
        for (const session of sessions) {
          session.close();
        }
        server.close(() => resolve());
      }),
  );
}

test('the config file is $ARUN_CONFIG, or arun/config.yaml in $XDG_CONFIG_HOME, or in ~/.config', () => {
  assert.equal(
    configFile({ARUN_CONFIG: '/etc/arun.yaml', XDG_CONFIG_HOME: '/xdg'}),
    '/etc/arun.yaml',
  );
  assert.equal(
    configFile({ARUN_CONFIG: 'arun.yaml'}),
    path.resolve('arun.yaml'),
  );
  assert.equal(
    configFile({ARUN_CONFIG: '', XDG_CONFIG_HOME: '/xdg'}),
    '/xdg/arun/config.yaml',
  );
  assert.equal(
    configFile({XDG_CONFIG_HOME: ''}),
    path.join(os.homedir(), '.config', 'arun', 'config.yaml'),
  );
});

test("a config file says which adaptor a verb goes through, and where the rpc adaptor's backend is, its paths relative to its folder", async () => {
  const root = home(
    'full',
    'adaptor: rpc\nadaptors:\n  rpc:\n    socket: run/arun.sock\n    path: /services/arun/\n',
  );
  assert.deepEqual(await loadConfig(configOf(root)), {
    adaptor: 'rpc',
    adaptors: {
      rpc: {
        socket: path.join(root, 'run', 'arun.sock'),
        path: '/services/arun',
      },
    },
  });
  const homed = home('homed', 'adaptors:\n  rpc:\n    socket: ~/arun.sock\n');
  assert.deepEqual(await loadConfig(configOf(homed)), {
    adaptors: {rpc: {socket: path.join(os.homedir(), 'arun.sock')}},
  });
  const absolute = home('absolute', 'adaptors: {rpc: {socket: /run/a.sock}}\n');
  assert.deepEqual(await loadConfig(configOf(absolute)), {
    adaptors: {rpc: {socket: '/run/a.sock'}},
  });
  // None, an empty one, or one of comments alone, says nothing.
  for (const text of ['', '# nothing yet\n']) {
    assert.deepEqual(await loadConfig(configOf(home('empty', text))), {
      adaptors: {},
    });
  }
  assert.deepEqual(await loadConfig(path.join(tmp, 'none', 'config.yaml')), {
    adaptors: {},
  });
});

test('a config file that is not one fails, saying where and why', async () => {
  const cases: Array<[string, RegExp]> = [
    ['- rpc\n', /it is not a mapping$/u],
    ['adaptr: rpc\n', /it has no "adaptr"; it has adaptor, adaptors$/u],
    ['adaptor: " "\n', /adaptor is not a name$/u],
    ['adaptors: {fleet: {}}\n', /adaptors has no "fleet"; it has rpc$/u],
    [
      'adaptors: {rpc: {path: /arun}}\n',
      /adaptors\.rpc\.socket is not a path$/u,
    ],
    [
      'adaptors: {rpc: {socket: a.sock, path: arun}}\n',
      /adaptors\.rpc\.path is not a path from the root, such as \/services\/arun$/u,
    ],
    [
      'adaptors: {rpc: {socket: a.sock, port: 1}}\n',
      /adaptors\.rpc has no "port"; it has socket, path$/u,
    ],
    ['adaptor: [rpc\n', /: .+/u],
  ];
  for (const [text, why] of cases) {
    const file = configOf(home('bad', text));
    const prefix = `the config ${file}: `;
    for (const loading of [
      () => loadConfig(file),
      () => defaultClient({env: {ARUN_CONFIG: file}}),
    ]) {
      await assert.rejects(loading(), (error: Error) => {
        assert.ok(error.message.startsWith(prefix), error.message);
        assert.match(error.message.slice(prefix.length), why);
        return true;
      });
    }
  }
  // One that cannot be read.
  const folder = path.join(tmp, 'folder');
  mkdirSync(folder, {recursive: true});
  await assert.rejects(
    loadConfig(folder),
    new RegExp(`^Error: the config ${folder}: EISDIR`, 'u'),
  );
});

test("the default client's adaptor is its option's, or $ARUN_ADAPTOR, or the config's, or fleet", async () => {
  const chosen = configOf(home('chosen', 'adaptor: rpc\n'));
  const plain = configOf(home('plain', ''));
  const cases: Array<[string, {adaptor?: string}, Record<string, string>]> = [
    ['rpc', {}, {ARUN_CONFIG: chosen}],
    ['fleet', {}, {ARUN_CONFIG: chosen, ARUN_ADAPTOR: 'fleet'}],
    ['rpc', {adaptor: 'rpc'}, {ARUN_CONFIG: plain, ARUN_ADAPTOR: 'fleet'}],
    ['fleet', {}, {ARUN_CONFIG: plain}],
  ];
  for (const [adaptor, options, env] of cases) {
    assert.equal((await defaultClient({...options, env})).adaptor, adaptor);
  }
  await assert.rejects(
    defaultClient({env: {ARUN_CONFIG: plain, ARUN_ADAPTOR: 'nope'}}),
    /^Error: no adaptor "nope"; there are fleet, rpc$/u,
  );
});

test('the default client may be given its adaptors', async () => {
  const plain = configOf(home('given', ''));
  const adaptors = {
    loopback: createLoopbackAdaptor({
      agents: [
        {
          agent: {name: 'hello', files: {}},
          run: async () => ({ok: true, text: 'Hello.'}),
        },
      ],
    }),
  };
  const client = await defaultClient({
    adaptors,
    env: {ARUN_CONFIG: plain, ARUN_ADAPTOR: 'loopback'},
  });
  assert.equal(client.adaptor, 'loopback');
  assert.deepEqual(await client.run('hello', {}), {
    result: 1,
    ok: true,
    text: 'Hello.',
  });
  // The adaptor is fleet unless something names another, given or not.
  await assert.rejects(
    defaultClient({adaptors, env: {ARUN_CONFIG: plain}}),
    /^Error: no adaptor "fleet"; there are loopback$/u,
  );
});

test('the rpc adaptor fails each verb, saying how to name its backend, when nothing names where it is', async () => {
  const plain = configOf(home('nowhere', ''));
  const why =
    /^Error: the rpc adaptor has no backend: set \$ARUN_RPC_SOCKET, or adaptors\.rpc\.socket in the config$/u;
  const client = await defaultClient({
    adaptor: 'rpc',
    env: {ARUN_CONFIG: plain, ARUN_RPC_SOCKET: ' '},
  });
  await assert.rejects(client.agents(), why);
  await assert.rejects(client.start('hello', {}), why);
  const rpc = defaultAdaptors({}, tmp).rpc as Adaptor;
  for (const verb of [
    () => rpc.status('run-1'),
    () => rpc.release('run-1'),
    () => rpc.runs(),
  ]) {
    await assert.rejects(verb(), why);
  }
});

test("the rpc adaptor reaches the backend at $ARUN_RPC_SOCKET, below $ARUN_RPC_PATH, or the config's, telling it the caller's folder; a run one default client starts, another goes on with", async () => {
  const named = new FakeBackend({name: 'named', files: {}});
  const configured = new FakeBackend({name: 'configured', files: {}});
  const root = home(
    'rpc',
    'adaptor: rpc\nadaptors:\n  rpc:\n    socket: c.sock\n    path: /c\n',
  );
  await serve(named, path.join(root, 'n.sock'), '/services/arun');
  await serve(configured, path.join(root, 'c.sock'), '/c');
  const env = {
    ARUN_CONFIG: configOf(root),
    ARUN_RPC_SOCKET: path.join(root, 'n.sock'),
    ARUN_RPC_PATH: '/services/arun',
  };
  const names = async (client: {agents(): Promise<readonly Agent[]>}) =>
    (await client.agents()).map(({name}) => name);
  const {ARUN_RPC_SOCKET: _socket, ARUN_RPC_PATH: _path, ...unnamed} = env;
  assert.deepEqual(
    await names(await defaultClient({env: unnamed, cwd: root})),
    ['configured'],
  );

  const work = path.join(root, 'work');
  mkdirSync(work);
  const client = await defaultClient({env, cwd: work});
  assert.equal(client.adaptor, 'rpc');
  assert.deepEqual(await names(client), ['named']);
  const run = await client.start('named', {});
  assert.equal(run.id, 'rpc:run-1');
  assert.deepEqual(named.projects, [work]);

  const again = (await defaultClient({env})).hydrate(run.id);
  assert.deepEqual(await again.status(), {state: 'ended', result: 1, ok: true});
  await assert.rejects(again.result(), /^Error: no result here$/u);
  await again.release();
  assert.deepEqual(named.released, ['run-1']);
  assert.deepEqual(configured.projects, []);
});
