import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

/**
 * BE-P0-03: exercises scripts/deploy-bundle.sh and scripts/rollback.sh
 * against a fake server. sudo, systemctl, and pg_dump are shims on PATH.
 */
const SCRIPTS = path.resolve('scripts');
const roots: string[] = [];

type Mode = 'healthy' | 'unhealthy' | 'legacy';

interface Sandbox {
  home: string;
  appDir: string;
  root: string;
  state: string;
  port: number;
  env: NodeJS.ProcessEnv;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        resolve(typeof address === 'object' && address ? address.port : 0),
      );
    });
  });
}

function write(file: string, text: string, mode?: number): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  if (mode !== undefined) {
    chmodSync(file, mode);
  }
}

function serverSource(mode: Mode, label: string): string {
  return `
const http = require('node:http');
http.createServer((req, res) => {
  if (req.url === '/health/ready') {
    res.writeHead(${mode === 'healthy' ? 200 : mode === 'legacy' ? 404 : 503});
    return res.end();
  }
  if (req.url === '/') {
    res.writeHead(${mode === 'unhealthy' ? 500 : 200});
    return res.end(${JSON.stringify(label)});
  }
  res.writeHead(404);
  res.end();
}).listen(Number(process.env.PORT), '127.0.0.1');
`;
}

function writeApp(
  dir: string,
  mode: Mode,
  label: string,
  migrateExit = 0,
): void {
  write(path.join(dir, 'package.json'), '{}\n');
  write(path.join(dir, 'dist/main.js'), serverSource(mode, label));
  write(
    path.join(dir, 'node_modules/prisma/build/index.js'),
    `require('node:fs').appendFileSync(process.env.MIGRATE_LOG, ${JSON.stringify(label)} + ' ' + process.argv.slice(2).join(' ') + '\\n');
process.exit(${migrateExit});\n`,
  );
}

function bundle(
  sandbox: Sandbox,
  label: string,
  mode: Mode,
  migrateExit = 0,
): string {
  const source = path.join(sandbox.state, `bundle-${label}`);
  writeApp(source, mode, label, migrateExit);
  const tarball = path.join(sandbox.state, `${label}.tar.gz`);
  const packed = spawnSync('tar', ['-czf', tarball, '-C', source, '.']);
  expect(packed.status).toBe(0);
  return tarball;
}

async function sandbox(): Promise<Sandbox> {
  const home = mkdtempSync(path.join(tmpdir(), 'fmf-deploy-'));
  roots.push(home);
  const state = path.join(home, 'state');
  const bin = path.join(home, 'bin');
  const port = await freePort();
  write(path.join(bin, 'sudo'), '#!/usr/bin/env bash\nexec "$@"\n', 0o755);
  write(
    path.join(bin, 'systemctl'),
    `#!/usr/bin/env bash
set -euo pipefail
[ "$1" = restart ] || exit 2
case "$2" in
  fitmyfeat-api) dir="$DEPLOY_HOME/fitmyfeat-backend"; env=.env ;;
  fitmyfeat-stage-api) dir="$DEPLOY_HOME/fitmyfeat-backend-staging"; env=.env.staging ;;
  *) exit 3 ;;
esac
pidfile="$FAKE_STATE/$2.pid"
if [ -f "$pidfile" ]; then
  pid=$(cat "$pidfile")
  kill "$pid" 2>/dev/null || true
  while kill -0 "$pid" 2>/dev/null; do sleep 0.05; done
fi
echo restart >> "$FAKE_STATE/$2.restarts"
cd "$dir"
nohup node --env-file="$env" dist/main.js >/dev/null 2>&1 &
echo $! > "$pidfile"
`,
    0o755,
  );
  write(
    path.join(bin, 'pg_dump'),
    `#!/usr/bin/env bash
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = --file ]; then out="$2"; shift; fi
  shift
done
echo "db=$PGDATABASE user=$PGUSER password_set=\${PGPASSWORD:+yes}" >> "$FAKE_STATE/pg_dump.log"
echo dump > "$out"
`,
    0o755,
  );
  const appDir = path.join(home, 'fitmyfeat-backend');
  writeApp(appDir, 'legacy', 'legacy');
  write(
    path.join(appDir, '.env'),
    `PORT=${port}\nDATABASE_URL="postgresql://app:s3cret@127.0.0.1:5432/fitmyfeat?schema=public"\n`,
  );
  write(path.join(appDir, 'uploads/gym-logos/logo.png'), 'logo');
  write(path.join(appDir, 'storage/member-documents/doc.pdf'), 'private');
  mkdirSync(state, { recursive: true });
  return {
    home,
    appDir,
    root: `${appDir}-releases`,
    state,
    port,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      DEPLOY_HOME: home,
      FAKE_STATE: state,
      MIGRATE_LOG: path.join(state, 'migrate.log'),
      HEALTH_TIMEOUT_SECONDS: '4',
    },
  };
}

function run(box: Sandbox, script: string, args: string[]) {
  const started = Date.now();
  const result = spawnSync('bash', [path.join(SCRIPTS, script), ...args], {
    env: box.env,
    encoding: 'utf8',
  });
  return {
    ...result,
    ms: Date.now() - started,
    output: `${result.stdout}\n${result.stderr}`,
  };
}

async function served(box: Sandbox): Promise<string> {
  const response = await fetch(`http://127.0.0.1:${box.port}/`);
  return response.text();
}

function live(box: Sandbox): string {
  return path.basename(readlinkSync(box.appDir));
}

function restarts(box: Sandbox): number {
  const file = path.join(box.state, 'fitmyfeat-api.restarts');
  return existsSync(file)
    ? readFileSync(file, 'utf8').trim().split('\n').length
    : 0;
}

function stopServers(box: Sandbox): void {
  for (const name of readdirSync(box.state).filter((file) =>
    file.endsWith('.pid'),
  )) {
    try {
      process.kill(Number(readFileSync(path.join(box.state, name), 'utf8')));
    } catch {
      // already stopped
    }
  }
}

describe('deploy-bundle.sh and rollback.sh', () => {
  let box: Sandbox;

  beforeEach(async () => {
    if (box) {
      stopServers(box);
    }
    box = await sandbox();
  });

  afterAll(() => {
    if (box) {
      stopServers(box);
    }
    for (const root of roots) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('adopts the old single-directory install, keeps uploads and storage, backs up, and goes live', async () => {
    const result = run(box, 'deploy-bundle.sh', [
      'main',
      bundle(box, 'r1', 'healthy'),
      'r1',
    ]);
    expect(result.status, result.output).toBe(0);
    expect(lstatSync(box.appDir).isSymbolicLink()).toBe(true);
    expect(live(box)).toBe('r1');
    expect(await served(box)).toBe('r1');
    // Data is in shared/ and reachable from the live release.
    expect(
      readFileSync(
        path.join(box.appDir, 'storage/member-documents/doc.pdf'),
        'utf8',
      ),
    ).toBe('private');
    expect(
      readFileSync(path.join(box.appDir, 'uploads/gym-logos/logo.png'), 'utf8'),
    ).toBe('logo');
    expect(readFileSync(path.join(box.root, 'shared/.env'), 'utf8')).toContain(
      'COOKIE_DOMAIN=.fitmyfeat.com',
    );
    // The old install was kept as a release to roll back to.
    expect(
      readdirSync(path.join(box.root, 'releases')).some((name) =>
        name.startsWith('legacy-'),
      ),
    ).toBe(true);
    // A backup ran before migrating, with the password passed by environment.
    expect(readFileSync(path.join(box.state, 'pg_dump.log'), 'utf8')).toContain(
      'db=fitmyfeat user=app password_set=yes',
    );
    const dumps = readdirSync(path.join(box.root, 'backups'));
    expect(dumps).toHaveLength(1);
    expect(
      statSync(path.join(box.root, 'backups', dumps[0]!)).mode & 0o777,
    ).toBe(0o600);
    expect(readFileSync(path.join(box.state, 'migrate.log'), 'utf8')).toBe(
      'r1 migrate deploy\n',
    );
  }, 60_000);

  it('AC2: leaves the previous release running when the new one fails its health check', async () => {
    expect(
      run(box, 'deploy-bundle.sh', [
        'main',
        bundle(box, 'good', 'healthy'),
        'good',
      ]).status,
    ).toBe(0);
    const result = run(box, 'deploy-bundle.sh', [
      'main',
      bundle(box, 'bad', 'unhealthy'),
      'bad',
    ]);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain('Restoring good');
    expect(live(box)).toBe('good');
    expect(await served(box)).toBe('good');
  }, 60_000);

  it('does not switch or restart when the migration fails', async () => {
    expect(
      run(box, 'deploy-bundle.sh', [
        'main',
        bundle(box, 'good', 'healthy'),
        'good',
      ]).status,
    ).toBe(0);
    const before = restarts(box);
    const result = run(box, 'deploy-bundle.sh', [
      'main',
      bundle(box, 'broken', 'healthy', 1),
      'broken',
    ]);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain('Migration failed');
    expect(live(box)).toBe('good');
    expect(restarts(box)).toBe(before);
    expect(existsSync(path.join(box.root, 'releases/broken'))).toBe(false);
    expect(await served(box)).toBe('good');
  }, 60_000);

  it('AC3: rollback.sh returns to the previous release in under a minute', async () => {
    expect(
      run(box, 'deploy-bundle.sh', ['main', bundle(box, 'v1', 'healthy'), 'v1'])
        .status,
    ).toBe(0);
    expect(
      run(box, 'deploy-bundle.sh', ['main', bundle(box, 'v2', 'healthy'), 'v2'])
        .status,
    ).toBe(0);
    expect(await served(box)).toBe('v2');
    const result = run(box, 'rollback.sh', ['main']);
    expect(result.status, result.output).toBe(0);
    expect(result.ms).toBeLessThan(60_000);
    expect(live(box)).toBe('v1');
    expect(await served(box)).toBe('v1');
    // A named release works too, including one built before /health/ready existed.
    const legacy = readdirSync(path.join(box.root, 'releases')).find((name) =>
      name.startsWith('legacy-'),
    )!;
    expect(run(box, 'rollback.sh', ['main', legacy]).status).toBe(0);
    expect(await served(box)).toBe('legacy');
  }, 90_000);

  it('keeps the five most recently live releases', async () => {
    for (const id of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']) {
      expect(
        run(box, 'deploy-bundle.sh', ['main', bundle(box, id, 'healthy'), id])
          .status,
      ).toBe(0);
    }
    const kept = readdirSync(path.join(box.root, 'releases')).sort();
    expect(kept).toEqual(['a2', 'a3', 'a4', 'a5', 'a6']);
    expect(live(box)).toBe('a6');
    // Storage survives every release swap.
    expect(
      readFileSync(
        path.join(box.appDir, 'storage/member-documents/doc.pdf'),
        'utf8',
      ),
    ).toBe('private');
  }, 120_000);

  it('refuses to deploy main without pg_dump unless the override is set', async () => {
    rmSync(path.join(box.home, 'bin/pg_dump'));
    const env = {
      ...box.env,
      PATH: `${path.join(box.home, 'bin')}:/usr/bin:/bin`,
    };
    const node = process.execPath;
    write(
      path.join(box.home, 'bin/node'),
      `#!/usr/bin/env bash\nexec ${JSON.stringify(node)} "$@"\n`,
      0o755,
    );
    const blocked = spawnSync(
      'bash',
      [
        path.join(SCRIPTS, 'deploy-bundle.sh'),
        'main',
        bundle(box, 'n1', 'healthy'),
        'n1',
      ],
      {
        env,
        encoding: 'utf8',
      },
    );
    expect(blocked.status).not.toBe(0);
    expect(blocked.stderr).toContain('pg_dump is not installed');
    expect(lstatSync(box.appDir).isSymbolicLink()).toBe(true);
    expect(live(box)).toMatch(/^legacy-/);
    const allowed = spawnSync(
      'bash',
      [
        path.join(SCRIPTS, 'deploy-bundle.sh'),
        'main',
        bundle(box, 'n2', 'healthy'),
        'n2',
      ],
      { env: { ...env, ALLOW_DEPLOY_WITHOUT_BACKUP: '1' }, encoding: 'utf8' },
    );
    expect(allowed.status, `${allowed.stdout}\n${allowed.stderr}`).toBe(0);
    expect(live(box)).toBe('n2');
  }, 60_000);
});
