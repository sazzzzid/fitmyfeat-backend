import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const domains = new Set(['identity', 'platform', 'gym', 'marketplace']);
const importPattern = /from\s+['"](\.[^'"]+)['"]/g;
const failures = [];

function domainOf(file) {
  const relative = path.relative(root, file).split(path.sep);
  if (relative[0] !== 'src') {
    return null;
  }
  if (domains.has(relative[1])) {
    return relative[1];
  }
  if (relative[1] === 'shared' || relative[1] === 'infrastructure') {
    return relative[1];
  }
  return null;
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else if (entry.name.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

function targetDomain(fromFile, specifier) {
  const resolved = path.normalize(path.join(path.dirname(fromFile), specifier));
  const relative = path.relative(root, resolved).split(path.sep);
  if (relative[0] === 'src' && domains.has(relative[1])) {
    return relative[1];
  }
  return null;
}

const allowlist = new Set(
  (await readFile(path.join(root, 'scripts/architecture-allowlist.txt'), 'utf8'))
    .split('\n')
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean)
    .map((line) => line.split(/\s+/).sort().join(' ')),
);

const graph = new Map();
for (const domain of domains) {
  graph.set(domain, new Set());
}

for (const file of await walk(path.join(root, 'src'))) {
  const source = domainOf(file);
  const text = await readFile(file, 'utf8');
  if (text.includes('forwardRef(')) {
    failures.push(`${path.relative(root, file)} imports forwardRef`);
  }
  for (const match of text.matchAll(importPattern)) {
    const specifier = match[1];
    const target = targetDomain(file, specifier);
    if (source === 'shared' || source === 'infrastructure') {
      if (target) {
        failures.push(
          `${path.relative(root, file)} imports ${target} through ${specifier}`,
        );
      }
      continue;
    }
    if (!source || !target || source === target) {
      continue;
    }
    if (specifier.includes('/modules/')) {
      failures.push(`${path.relative(root, file)} imports legacy modules path ${specifier}`);
    }
    if (!specifier.endsWith('/public.js') && !specifier.endsWith('/public.ts')) {
      failures.push(
        `${path.relative(root, file)} imports ${target} outside public.ts (${specifier})`,
      );
    }
    graph.get(source).add(target);
  }
}

const cycles = [];
const color = new Map([...domains].map((domain) => [domain, 'white']));

function visit(node, stack) {
  color.set(node, 'gray');
  stack.push(node);
  for (const next of graph.get(node)) {
    if (color.get(next) === 'gray') {
      cycles.push(stack.slice(stack.indexOf(next)));
      continue;
    }
    if (color.get(next) === 'white') {
      visit(next, stack);
    }
  }
  stack.pop();
  color.set(node, 'black');
}

for (const domain of domains) {
  if (color.get(domain) === 'white') {
    visit(domain, []);
  }
}

const reported = new Set();
for (const cycle of cycles) {
  const key = [...new Set(cycle)].sort().join(' ');
  if (reported.has(key) || allowlist.has(key)) {
    continue;
  }
  reported.add(key);
  failures.push(`import cycle: ${cycle.join(' -> ')}`);
}

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('architecture check passed');
