import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import {createServer, type ServerHttp2Session} from 'node:http2';
import os from 'node:os';
import path from 'node:path';
import {after, test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {connectNodeAdapter} from '@connectrpc/connect-node';
import {
  createLoopbackAdaptor,
  LOOPBACK_TRACE,
  type LoopbackAgent,
} from '../adaptors/loopback.js';
import type {Agent} from '../api/model.js';
import type {Adaptor} from '../client/adaptor.js';
import {FakeBackend} from '../rpc/fake-backend.test.util.js';
import {routes} from '../rpc/index.js';
import {type CliContext, main} from './cli.js';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'arun-cli-'));
after(() => rmSync(tmp, {recursive: true, force: true}));

function write(dir: string, files: Record<string, string>): string {
  const root = path.join(tmp, dir);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
    writeFileSync(path.join(root, file), text);
  }
  return root;
}

/**
 * `backend` served on the socket `socket`, below `prefix`, closed after the
 * tests.
 */
async function serve(
  backend: FakeBackend,
  socket: string,
  prefix = '',
): Promise<void> {
  const server = createServer(
    connectNodeAdapter({
      routes: routes(() => backend),
      ...(prefix === '' ? {} : {requestPathPrefix: prefix}),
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

const GREET: Agent = {
  name: 'greet',
  description: 'Write a greeting card.',
  files: {card: {kind: 'file', mode: 'out', description: 'The card.'}},
  args: {
    type: 'object',
    properties: {name: {type: 'string'}},
    required: ['name'],
  },
};

/** greet's agent: it writes the card, and says whom it greeted. */
const greeter: LoopbackAgent = {
  agent: GREET,
  async run({placed, trace}) {
    const name = placed.args.name as string;
    writeFileSync(placed.places.card as string, `Hello, ${name}.\n`);
    trace({type: 'wrote', file: 'card'});
    return {ok: true, text: `Greeted ${name}.`};
  },
};

/**
 * sort's agent: it writes what it was given to sort, the files of its notes,
 * into its out, and says what it was asked, its notes' place as `<notes>`.
 */
const sorter: LoopbackAgent = {
  agent: {
    name: 'sort',
    description: 'Sort notes.',
    files: {
      notes: {mode: 'in', description: 'What to sort.'},
      out: {kind: 'file', mode: 'out', description: 'Sorted.'},
    },
    args: {
      type: 'object',
      properties: {
        count: {type: 'integer', description: 'How many at most.'},
        style: {type: 'string'},
        tags: {type: 'array', items: {type: 'string'}},
      },
      required: ['count'],
    },
  },
  async run({placed}) {
    const notes = placed.places.notes as string;
    const given = statSync(notes).isDirectory()
      ? readdirSync(notes).sort()
      : [path.basename(notes)];
    writeFileSync(placed.places.out as string, `${given.join(',')}\n`);
    const {count, style, tags} = placed.args;
    return {
      ok: true,
      text: JSON.stringify({count, style, tags}).replaceAll(notes, '<notes>'),
    };
  },
};

/** fail's agent: it fails, saying what it tried. */
const failer: LoopbackAgent = {
  agent: {name: 'fail', files: {}},
  run: async () => ({ok: false, text: 'Tried.', failure: 'no luck'}),
};

/** hold's agent: it runs until its run is stopped. */
const holder: LoopbackAgent = {
  agent: {name: 'hold', description: 'Wait.', files: {}},
  run: ({signal}) =>
    new Promise(resolve =>
      signal.addEventListener(
        'abort',
        () => resolve({ok: true, text: 'Stopped.'}),
        {once: true},
      ),
    ),
};

/** The loopback adaptor, its backend running the tests' agents. */
function loopback(): Adaptor {
  return createLoopbackAdaptor({agents: [greeter, sorter, failer, holder]});
}

const home = write('home', {
  'call.json': JSON.stringify({files: {card: 'card.txt'}, args: {name: 'Ana'}}),
  'a.md': 'a\n',
  'b.md': 'b\n',
});

/** No config file: none is there. */
const NO_CONFIG = path.join(tmp, 'no-config.yaml');

interface Ran {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs `argv` in `options.cwd`, by default the caller's folder, through
 * `options.adaptor`, by default a loopback adaptor of its own, as
 * `$ARUN_ADAPTOR` names it; gives its exit code and output.
 */
async function arun(
  argv: readonly string[],
  options: {
    adaptor?: Adaptor;
    stdin?: string;
    cwd?: string;
    env?: CliContext['env'];
    signal?: AbortSignal;
  } = {},
): Promise<Ran> {
  let stdout = '';
  let stderr = '';
  const context: CliContext = {
    cwd: options.cwd ?? home,
    env: {ARUN_CONFIG: NO_CONFIG, ARUN_ADAPTOR: 'loopback', ...options.env},
    stdin: (async function* () {
      yield options.stdin ?? '';
    })(),
    stdout: text => void (stdout += text),
    stderr: text => void (stderr += text),
    adaptors: {loopback: options.adaptor ?? loopback()},
    ...(options.signal === undefined ? {} : {signal: options.signal}),
  };
  return {code: await main(argv, context), stdout, stderr};
}

test('arun agents lists the agents of the backend, a line each, its name and what it does', async () => {
  assert.deepEqual(await arun(['agents']), {
    code: 0,
    stdout: [
      'fail',
      'greet  Write a greeting card.',
      'hold   Wait.',
      'sort   Sort notes.',
      '',
    ].join('\n'),
    stderr: '',
  });
  const none = createLoopbackAdaptor({agents: []});
  assert.deepEqual(await arun(['agents'], {adaptor: none}), {
    code: 0,
    stdout: '',
    stderr: '',
  });
});

test('arun describe gives what an agent takes, and arun check checks a call of it, without running it', async () => {
  const described = await arun(['describe', 'greet']);
  assert.equal(described.code, 0);
  assert.deepEqual(JSON.parse(described.stdout), GREET);
  assert.deepEqual(await arun(['describe', 'nope']), {
    code: 3,
    stdout: '',
    stderr: 'arun: no agent nope\n',
  });
  assert.deepEqual(await arun(['check', 'greet', '--call', 'call.json']), {
    code: 0,
    stdout: 'greet: the call fits the agent\n',
    stderr: '',
  });
  assert.deepEqual(
    await arun(['check', 'greet', 'card=card.txt', 'name=Ana']),
    {code: 0, stdout: 'greet: the call fits the agent\n', stderr: ''},
  );
  const unfit = await arun([
    'check',
    'greet',
    '--call-json',
    '{"files": {"card": "card.txt"}}',
  ]);
  assert.equal(unfit.code, 3);
  assert.equal(unfit.stdout, '');
  assert.match(
    unfit.stderr,
    /^arun: .*\n {2}args: must have required property 'name'\n$/su,
  );
  // Checking runs nothing.
  const adaptor = loopback();
  await arun(['check', 'greet', '--call', 'call.json'], {adaptor});
  assert.deepEqual(await adaptor.runs(), []);
});

test('arun usage shows how to run an agent, its files and its top-level args as pairs', async () => {
  assert.deepEqual(await arun(['usage', 'greet']), {
    code: 0,
    stdout: [
      'Write a greeting card.',
      '',
      'usage: arun run greet card=<path> name=<string>',
      '',
      'Files:',
      '  card=<path>  out, a file: The card.',
      '',
      'Args:',
      '  name=<string>  string, required',
      '',
      '`arun describe greet` gives the whole schema of its args.',
      '',
    ].join('\n'),
    stderr: '',
  });
  assert.deepEqual(await arun(['usage', 'sort']), {
    code: 0,
    stdout: [
      'Sort notes.',
      '',
      'usage: arun run sort notes=<path> out=<path> count:=<json> [style=<string>] [tags:=<json>]',
      '',
      'Files:',
      '  notes=<path>  in, a file or a directory, or several paths, each its own pair: What to sort.',
      '  out=<path>    out, a file: Sorted.',
      '',
      'Args:',
      '  count:=<json>   integer, required: How many at most.',
      '  style=<string>  string',
      '  tags:=<json>    array',
      '',
      '`arun describe sort` gives the whole schema of its args.',
      '',
    ].join('\n'),
    stderr: '',
  });
  assert.deepEqual(await arun(['usage', 'fail']), {
    code: 0,
    stdout: 'usage: arun run fail\n',
    stderr: '',
  });
});

test("arun run runs an agent, puts its outputs at the call's paths, releases the run, and prints its result", async () => {
  const caller = write('run', {
    'call.json': JSON.stringify({
      files: {card: 'card.txt'},
      args: {name: 'Ana'},
    }),
  });
  const adaptor = loopback();
  assert.deepEqual(
    await arun(['run', 'greet', '--call', '-'], {
      adaptor,
      cwd: caller,
      stdin: readFileSync(path.join(caller, 'call.json'), 'utf8'),
    }),
    {
      code: 0,
      stdout: '{"result":1,"ok":true,"text":"Greeted Ana."}\n',
      stderr: '',
    },
  );
  assert.equal(
    readFileSync(path.join(caller, 'card.txt'), 'utf8'),
    'Hello, Ana.\n',
  );
  assert.deepEqual(await adaptor.runs(), []);
  assert.deepEqual(
    await arun(['run', 'greet', 'card=other.txt', 'name=Bo', '--text'], {
      cwd: caller,
    }),
    {code: 0, stdout: 'Greeted Bo.\n', stderr: ''},
  );
  assert.equal(
    readFileSync(path.join(caller, 'other.txt'), 'utf8'),
    'Hello, Bo.\n',
  );
});

test('a run that failed exits with 1, --text printing its text, and why it failed on stderr', async () => {
  assert.deepEqual(await arun(['run', 'fail']), {
    code: 1,
    stdout: '{"result":1,"ok":false,"text":"Tried.","failure":"no luck"}\n',
    stderr: '',
  });
  assert.deepEqual(await arun(['run', 'fail', '--text']), {
    code: 1,
    stdout: 'Tried.\n',
    stderr: 'arun: no luck\n',
  });
});

test("arun start gives a run's id, which later commands finish, as often as asked, putting the outputs they are given pairs for, and release; finish --release does both", async () => {
  // One backend, across the commands.
  const adaptor = loopback();
  const started = await arun(['start', 'greet', 'name=Ana'], {adaptor});
  assert.equal(started.code, 0);
  const run = started.stdout.trim();
  assert.match(run, /^loopback:[0-9a-f-]+$/u);
  const id = run.slice('loopback:'.length);
  const second = (
    await arun(['start', 'greet', '--call', 'call.json'], {adaptor})
  ).stdout.trim();
  const finished = await arun(['finish', run, 'card=later/card.txt'], {
    adaptor,
  });
  assert.deepEqual(finished, {
    code: 3,
    stdout: '',
    stderr:
      'arun: the targets do not fit:\n  card: cannot go in ' +
      path.join(home, 'later') +
      ', which does not exist\n',
  });
  mkdirSync(path.join(home, 'later'));
  assert.deepEqual(
    await arun(['finish', run, 'card=later/card.txt'], {adaptor}),
    {
      code: 0,
      stdout: '{"result":1,"ok":true,"text":"Greeted Ana."}\n',
      stderr: '',
    },
  );
  assert.equal(
    readFileSync(path.join(home, 'later', 'card.txt'), 'utf8'),
    'Hello, Ana.\n',
  );
  // Without pairs, it puts nothing.
  assert.equal((await arun(['finish', run], {adaptor})).code, 0);
  assert.deepEqual(await arun(['release', run], {adaptor}), {
    code: 0,
    stdout: '',
    stderr: '',
  });
  assert.deepEqual(await arun(['finish', run], {adaptor}), {
    code: 3,
    stdout: '',
    stderr: `arun: no run ${id}\n`,
  });
  assert.equal(
    (
      await arun(['finish', second, 'card=second.txt', '--release'], {
        adaptor,
      })
    ).code,
    0,
  );
  assert.equal(
    readFileSync(path.join(home, 'second.txt'), 'utf8'),
    'Hello, Ana.\n',
  );
  assert.equal((await arun(['status', second], {adaptor})).code, 3);
  assert.deepEqual(await adaptor.runs(), []);
});

test('a call is given as pairs, a declared file its path, or its paths, an arg a string or JSON, over the JSON of a call', async () => {
  const pairs = write('pairs', {
    'a.md': 'a\n',
    'b.md': 'b\n',
    'call.json': JSON.stringify({
      files: {notes: 'a.md', out: 'old.txt'},
      args: {count: 1, style: 'plain'},
    }),
  });
  const ran = await arun(
    [
      'run',
      'sort',
      'notes=a.md',
      'notes=b.md',
      'out=sorted.txt',
      'count:=3',
      'tags:=["x","y"]',
      'style=terse, as in ${notes}/a.md',
      '--text',
    ],
    {cwd: pairs},
  );
  assert.deepEqual(ran, {
    code: 0,
    stdout:
      '{"count":3,"style":"terse, as in <notes>/a.md","tags":["x","y"]}\n',
    stderr: '',
  });
  assert.equal(
    readFileSync(path.join(pairs, 'sorted.txt'), 'utf8'),
    'a.md,b.md\n',
  );
  // The pairs replace what the call's JSON gives their names.
  const over = await arun(
    ['run', 'sort', '--call', 'call.json', 'out=new.txt', '--text'],
    {cwd: pairs},
  );
  assert.deepEqual(over, {
    code: 0,
    stdout: '{"count":1,"style":"plain"}\n',
    stderr: '',
  });
  assert.equal(readFileSync(path.join(pairs, 'new.txt'), 'utf8'), 'a.md\n');
  // A string where the schema asks a number is the call's, refused.
  const unfit = await arun(
    ['check', 'sort', 'notes=a.md', 'out=x', 'count=3'],
    {
      cwd: pairs,
    },
  );
  assert.equal(unfit.code, 3);
  assert.match(unfit.stderr, /args\.count: must be integer/u);
  const notJson = await arun(['check', 'sort', '--call-json', '{'], {
    cwd: pairs,
  });
  assert.equal(notJson.code, 3);
  assert.match(notJson.stderr, /^arun: the call is not JSON: /u);
  for (const argv of [
    ['run', 'sort', 'notes=a.md', 'out=x', 'count:=1', 'count:=2'],
    ['run', 'sort', 'notes=a.md', 'notes:=["b.md"]', 'out=x', 'count:=1'],
    ['run', 'sort', 'count:=nope'],
    ['run', 'sort', '=a'],
    ['run', 'sort', 'a'],
    ['run', 'sort', '--call', 'call.json', '--call-json', '{}'],
  ]) {
    const refused = await arun(argv, {cwd: pairs});
    assert.equal(refused.code, 2, argv.join(' '));
    assert.match(refused.stderr, /^arun: [^]*\nusage: arun agents/u);
  }
});

test('arun status, result and trace look into a run without waiting for it; --trace writes its trace as run and finish finish it', async () => {
  const adaptor = loopback();
  const run = (
    await arun(['start', 'greet', '--call', 'call.json'], {adaptor})
  ).stdout.trim();
  // Once it finished, without pairs, putting nothing.
  assert.equal((await arun(['finish', run], {adaptor})).code, 0);
  assert.deepEqual(await arun(['status', run], {adaptor}), {
    code: 0,
    stdout: '{"state":"ended","result":1,"ok":true}\n',
    stderr: '',
  });
  assert.deepEqual(await arun(['result', run, '--text'], {adaptor}), {
    code: 0,
    stdout: 'Greeted Ana.\n',
    stderr: '',
  });
  assert.deepEqual(await arun(['result', run, 'card=result.txt'], {adaptor}), {
    code: 0,
    stdout: '{"result":1,"ok":true,"text":"Greeted Ana."}\n',
    stderr: '',
  });
  assert.equal(
    readFileSync(path.join(home, 'result.txt'), 'utf8'),
    'Hello, Ana.\n',
  );
  const traced = await arun(['trace', run], {adaptor});
  assert.equal(traced.code, 0);
  const lines = traced.stdout
    .trimEnd()
    .split('\n')
    .map(line => JSON.parse(line) as {type?: string});
  assert.deepEqual(lines[0], {format: LOOPBACK_TRACE});
  assert.deepEqual(
    lines.slice(1).map(event => event.type),
    ['admitted', 'wrote', 'ended'],
  );
  assert.equal(
    (
      await arun(['finish', run, '--release', '--trace', 'traces/wait.jsonl'], {
        adaptor,
      })
    ).code,
    0,
  );
  assert.equal(
    readFileSync(path.join(home, 'traces', 'wait.jsonl'), 'utf8'),
    traced.stdout,
  );
  assert.deepEqual(await arun(['status', run], {adaptor}), {
    code: 3,
    stdout: '',
    stderr: `arun: no run ${run.slice('loopback:'.length)}\n`,
  });
  assert.equal(
    (
      await arun([
        'run',
        'greet',
        '--call',
        'call.json',
        '--trace',
        'traces/run.jsonl',
      ])
    ).code,
    0,
  );
  assert.match(
    readFileSync(path.join(home, 'traces', 'run.jsonl'), 'utf8'),
    /^\{"format":"arun-loopback"\}\n\{"type":"admitted",.*\n\{"type":"wrote","file":"card"\}\n\{"type":"ended",/u,
  );
});

test('a run without a result yet has none to give, and arun runs lists the runs the backend knows, a line of JSON each', async () => {
  const adaptor = loopback();
  assert.deepEqual(await arun(['runs'], {adaptor}), {
    code: 0,
    stdout: '',
    stderr: '',
  });
  const held = (await arun(['start', 'hold'], {adaptor})).stdout.trim();
  const id = held.slice('loopback:'.length);
  assert.deepEqual(await arun(['status', held], {adaptor}), {
    code: 0,
    stdout: '{"state":"running"}\n',
    stderr: '',
  });
  assert.deepEqual(await arun(['result', held], {adaptor}), {
    code: 3,
    stdout: '',
    stderr: `arun: the run ${id} has no result yet\n`,
  });
  assert.deepEqual(await arun(['runs'], {adaptor}), {
    code: 0,
    stdout: `${JSON.stringify({id: held, agent: 'hold', status: {state: 'running'}})}\n`,
    stderr: '',
  });
  assert.equal((await arun(['release', held], {adaptor})).code, 0);
  assert.equal((await arun(['runs'], {adaptor})).stdout, '');
});

test('an adaptor is chosen by name, among those the command is given', async () => {
  const unknown = await arun([
    'run',
    'greet',
    '--call',
    'call.json',
    '--adaptor',
    'elsewhere',
  ]);
  assert.deepEqual(unknown, {
    code: 3,
    stdout: '',
    stderr: 'arun: no adaptor "elsewhere"; there are loopback\n',
  });
  let stdout = '';
  const context: CliContext = {
    cwd: home,
    env: {ARUN_CONFIG: NO_CONFIG, ARUN_ADAPTOR: 'quiet'},
    stdin: (async function* () {})(),
    stdout: text => void (stdout += text),
    stderr: () => {},
    adaptors: {
      loud: loopback(),
      quiet: createLoopbackAdaptor({
        agents: [
          {
            agent: GREET,
            run: async ({placed}) => (
              writeFileSync(placed.places.card as string, 'Hi.\n'),
              {ok: true, text: ''}
            ),
          },
        ],
      }),
    },
  };
  assert.equal(await main(['run', 'greet', '--call', 'call.json'], context), 0);
  assert.deepEqual(JSON.parse(stdout), {result: 1, ok: true, text: ''});
  assert.equal(readFileSync(path.join(home, 'card.txt'), 'utf8'), 'Hi.\n');
  stdout = '';
  assert.equal(
    await main(
      ['run', 'greet', '--call', 'call.json', '--adaptor', 'loud'],
      context,
    ),
    0,
  );
  assert.equal(JSON.parse(stdout).text, 'Greeted Ana.');
  // A run's id names its adaptor.
  stdout = '';
  assert.equal(
    await main(['start', 'greet', 'name=Bo', '--adaptor', 'loud'], context),
    0,
  );
  const run = stdout.trim();
  assert.match(run, /^loud:/u);
  assert.equal(await main(['release', run], context), 0);
});

/** greet's agent on a backend of the rpc adaptor. */
function rpcBackend(text: string): FakeBackend {
  return new FakeBackend([
    {
      agent: GREET,
      run: async placed => (
        writeFileSync(placed.places.card as string, `${text}\n`),
        {ok: true, text: 'Sent.'}
      ),
    },
  ]);
}

test('arun --adaptor rpc runs on the backend at $ARUN_RPC_SOCKET, below $ARUN_RPC_PATH, telling it the working directory', async () => {
  const backend = rpcBackend('From the backend.');
  const socket = path.join(tmp, 'backend.sock');
  await serve(backend, socket, '/services/arun');
  let stdout = '';
  const context: CliContext = {
    cwd: home,
    env: {
      ARUN_CONFIG: NO_CONFIG,
      ARUN_RPC_SOCKET: socket,
      ARUN_RPC_PATH: '/services/arun',
    },
    stdin: (async function* () {})(),
    stdout: text => void (stdout += text),
    stderr: () => {},
  };
  assert.equal(await main(['agents', '--adaptor', 'rpc'], context), 0);
  assert.equal(stdout, 'greet  Write a greeting card.\n');
  stdout = '';
  assert.equal(
    await main(
      ['run', 'greet', '--call', 'call.json', '--adaptor', 'rpc'],
      context,
    ),
    0,
  );
  assert.deepEqual(JSON.parse(stdout), {result: 1, ok: true, text: 'Sent.'});
  assert.equal(
    readFileSync(path.join(home, 'card.txt'), 'utf8'),
    'From the backend.\n',
  );
  assert.deepEqual(backend.submitted, [{agent: 'greet', project: home}]);
  assert.equal(backend.released.length, 1);
  let stderr = '';
  assert.equal(
    await main(['run', 'greet', '--call', 'call.json', '--adaptor', 'rpc'], {
      ...context,
      env: {...context.env, ARUN_RPC_SOCKET: undefined},
      stderr: text => void (stderr += text),
    }),
    3,
  );
  assert.equal(
    stderr,
    'arun: the rpc adaptor has no backend: set $ARUN_RPC_SOCKET, or adaptors.rpc.socket in the config\n',
  );
});

test("the config file chooses the adaptor, and the backend's socket, a path relative to its folder, and its calls' path; the command line and the environment come first", async () => {
  const backend = rpcBackend('Configured.');
  const rpc =
    'adaptors:\n  rpc:\n    socket: sockets/arun.sock\n    path: /services/arun/\n';
  const configDir = write('config', {
    'rpc.yaml': `# Runs go to the backend.\nadaptor: rpc\n${rpc}`,
    'fleet.yaml': `adaptor: fleet\n${rpc}`,
  });
  mkdirSync(path.join(configDir, 'sockets'));
  await serve(
    backend,
    path.join(configDir, 'sockets', 'arun.sock'),
    '/services/arun',
  );
  const run = async (
    config: string,
    env: CliContext['env'],
    argv: readonly string[] = [],
  ): Promise<number> =>
    main(['run', 'greet', '--call', 'call.json', ...argv], {
      cwd: home,
      env: {ARUN_CONFIG: path.join(configDir, config), ...env},
      stdin: (async function* () {})(),
      stdout: () => {},
      stderr: () => {},
    });
  assert.equal(await run('rpc.yaml', {}), 0);
  assert.equal(
    readFileSync(path.join(home, 'card.txt'), 'utf8'),
    'Configured.\n',
  );
  assert.equal(backend.submitted.length, 1);
  // --adaptor, and $ARUN_ADAPTOR, before the config's adaptor; --adaptor
  // first.
  assert.equal(await run('fleet.yaml', {}, ['--adaptor', 'rpc']), 0);
  assert.equal(await run('fleet.yaml', {ARUN_ADAPTOR: 'rpc'}), 0);
  assert.equal(
    await run('fleet.yaml', {ARUN_ADAPTOR: 'elsewhere'}, ['--adaptor', 'rpc']),
    0,
  );
  assert.equal(backend.submitted.length, 4);
  // $ARUN_RPC_SOCKET before the config's socket.
  assert.equal(
    await run('rpc.yaml', {ARUN_RPC_SOCKET: path.join(tmp, 'nothing.sock')}),
    3,
  );
  assert.equal(backend.submitted.length, 4);
});

test('a config file that is not one fails the command, saying where and why', async () => {
  const cases: Array<[string, RegExp]> = [
    [
      'adaptor: rpc\npath: x\n',
      /config\.yaml: it has no "path"; it has adaptor, adaptors\n$/u,
    ],
    [
      'adaptors:\n  loopback: {}\n',
      /config\.yaml: adaptors has no "loopback"; it has rpc\n$/u,
    ],
    [
      'adaptors:\n  rpc: { socket: 3 }\n',
      /config\.yaml: adaptors\.rpc\.socket is not a path\n$/u,
    ],
    [
      'adaptors:\n  rpc: { socket: s.sock, path: services/arun }\n',
      /config\.yaml: adaptors\.rpc\.path is not a path from the root, such as \/services\/arun\n$/u,
    ],
    ['adaptor: [rpc]\n', /config\.yaml: adaptor is not a name\n$/u],
    ['- rpc\n', /config\.yaml: it is not a mapping\n$/u],
    ['adaptor: : :\n', /config\.yaml: /u],
  ];
  for (const [text, expected] of cases) {
    const dir = write('broken', {'config.yaml': text});
    const {code, stdout, stderr} = await arun(['agents'], {
      env: {ARUN_CONFIG: path.join(dir, 'config.yaml')},
    });
    assert.equal(code, 3, text);
    assert.equal(stdout, '', text);
    assert.match(stderr, expected, text);
    assert.ok(
      stderr.startsWith(`arun: the config ${dir}/config.yaml: `),
      stderr,
    );
  }
});

test('a config file is found in $XDG_CONFIG_HOME, and an empty one says nothing', async () => {
  const xdg = write('xdg', {'arun/config.yaml': ''});
  const env = {ARUN_CONFIG: undefined, XDG_CONFIG_HOME: xdg};
  assert.equal((await arun(['agents'], {env})).code, 0);
  writeFileSync(path.join(xdg, 'arun', 'config.yaml'), 'adaptor: elsewhere\n');
  assert.deepEqual(
    await arun(['agents'], {env: {...env, ARUN_ADAPTOR: undefined}}),
    {
      code: 3,
      stdout: '',
      stderr: 'arun: no adaptor "elsewhere"; there are loopback\n',
    },
  );
});

test('a command line that is not one gives the usage', async () => {
  for (const argv of [
    [],
    ['run'],
    ['status'],
    ['frobnicate', 'x'],
    ['run', 'a', 'b'],
    ['run', 'greet', '--nope'],
    ['agents', 'greet'],
    ['describe', 'greet', 'name=Ana'],
    ['describe', 'greet', '--call', 'call.json'],
    ['status', 'loopback:1', '--trace', 't.jsonl'],
    ['status', 'loopback:1', 'a=b'],
    ['status', 'loopback:1', '--adaptor', 'loopback'],
    ['result', 'loopback:1', '--release'],
    ['finish', 'loopback:1', 'a:="b"'],
    ['finish', 'loopback:1', 'a=b', 'a=c'],
    ['exec'],
    ['exec', '--inspect'],
  ]) {
    const {code, stdout, stderr} = await arun(argv);
    assert.equal(code, 2, argv.join(' '));
    assert.equal(stdout, '', argv.join(' '));
    assert.match(stderr, /^arun: [^]*\nusage: arun agents/u, argv.join(' '));
  }
  const help = await arun(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /^usage: arun agents/u);
  assert.deepEqual(await arun(['run', 'greet', '-h']), help);
});

test('an interrupted command exits with 130, arun run releasing its run, and arun finish keeping it', async () => {
  const adaptor = loopback();
  const interrupt = new AbortController();
  const running = arun(['run', 'hold'], {adaptor, signal: interrupt.signal});
  setTimeout(() => interrupt.abort(new Error('interrupted by SIGINT')), 50);
  assert.deepEqual(await running, {
    code: 130,
    stdout: '',
    stderr: 'arun: interrupted by SIGINT\n',
  });
  assert.deepEqual(await adaptor.runs(), []);

  const held = (await arun(['start', 'hold'], {adaptor})).stdout.trim();
  const waiting = new AbortController();
  const finishing = arun(['finish', held, '--release'], {
    adaptor,
    signal: waiting.signal,
  });
  setTimeout(() => waiting.abort(new Error('interrupted by SIGTERM')), 50);
  assert.deepEqual(await finishing, {
    code: 130,
    stdout: '',
    stderr: 'arun: interrupted by SIGTERM\n',
  });
  assert.deepEqual(await arun(['status', held], {adaptor}), {
    code: 0,
    stdout: '{"state":"running"}\n',
    stderr: '',
  });
  assert.equal((await arun(['release', held], {adaptor})).code, 0);
});

test("arun exec runs a node program, its imports of @sleepymug/arun finding the command's, wherever it is, with its args, and exits as it exits", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'arun-exec-'));
  after(() => rmSync(dir, {recursive: true, force: true}));
  writeFileSync(
    path.join(dir, 'program.mts'),
    [
      'import {readCall} from "@sleepymug/arun";',
      'import {admit} from "@sleepymug/arun/backend";',
      'const call: {args: {n: number}} = {args: {n: 1}};',
      'console.log(typeof admit, JSON.stringify(readCall(call)), process.argv.slice(2).join(" "));',
      'process.exit(7);',
      '',
    ].join('\n'),
  );
  writeFileSync(
    path.join(dir, 'killed.mjs'),
    'process.kill(process.pid, "SIGTERM");\n',
  );
  const main = fileURLToPath(new URL('./main.js', import.meta.url));
  const ran = spawnSync(
    process.execPath,
    [main, 'exec', 'program.mts', 'a', '--b'],
    {cwd: dir, encoding: 'utf8'},
  );
  assert.equal(ran.stderr, '');
  assert.equal(ran.stdout, 'function {"files":{},"args":{"n":1}} a --b\n');
  assert.equal(ran.status, 7);
  // A program a signal ended: 128 and the signal's number.
  const killed = spawnSync(process.execPath, [main, 'exec', 'killed.mjs'], {
    cwd: dir,
    encoding: 'utf8',
  });
  assert.equal(killed.status, 128 + os.constants.signals.SIGTERM);
});
