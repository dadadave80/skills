#!/usr/bin/env node
// working-app helper. No dependencies; runs with node or bun.
//   flows.mjs actions [artifactsDir ...] [--src=prefix,prefix]
//       List state-changing contract functions from compiled ABIs (Foundry out/, Hardhat artifacts/).
//   flows.mjs check [flowsFile]
//       Validate frontend-flows.json and print the status summary. Exit 0 only when complete.
//   flows.mjs hook
//       Stop hook for Claude Code or Codex. Reads the hook JSON on stdin and blocks a
//       finish message while flows are still todo.
import fs from 'node:fs';
import path from 'node:path';

const STATUSES = ['todo', 'passing', 'untested', 'blocked', 'excluded'];
const CLAIM =
  /\b(done|complete|completed|finished|fully (functional|working|implemented)|production[- ]ready|ready (to|for) (ship|deploy|review|use)|all (flows|features|tests) (pass|are passing|work))\b/i;
const [cmd, ...rest] = process.argv.slice(2);

// ---------- flows file ----------

function findFlows(startDir) {
  if (process.env.WORKING_APP_FLOWS) {
    const file = path.resolve(startDir, process.env.WORKING_APP_FLOWS);
    return fs.existsSync(file) ? { file, root: startDir } : null;
  }
  let dir = path.resolve(startDir);
  for (;;) {
    const file = path.join(dir, 'frontend-flows.json');
    if (fs.existsSync(file)) return { file, root: dir };
    const parent = path.dirname(dir);
    if (parent === dir || fs.existsSync(path.join(dir, '.git'))) return null; // stop at the repo root
    dir = parent;
  }
}

function inspect({ file, root }) {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  const out = { counts, problems: [], todo: [], total: 0, phase: 'build' };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    out.problems.push(`${file} is not valid JSON: ${err.message}`);
    return out;
  }
  const flows = data && Array.isArray(data.flows) ? data.flows : [];
  if (!flows.length) out.problems.push('"flows" is missing or empty');
  out.total = flows.length;
  out.phase = data && data.phase === 'review' ? 'review' : 'build';
  const seen = new Set();
  flows.forEach((f, i) => {
    const id = f && f.id ? String(f.id) : `row ${i + 1}`;
    if (!f || typeof f !== 'object') {
      out.problems.push(`${id}: not an object`);
      return;
    }
    for (const key of ['id', 'role', 'action', 'backend']) {
      if (!f[key]) out.problems.push(`${id}: missing "${key}"`);
    }
    if (seen.has(id)) out.problems.push(`${id}: duplicate id`);
    seen.add(id);
    if (!STATUSES.includes(f.status)) {
      out.problems.push(`${id}: status must be one of ${STATUSES.join(', ')}`);
      return;
    }
    counts[f.status] += 1;
    if (f.status === 'todo') out.todo.push(id);
    if (f.status === 'passing') {
      if (!f.test) out.problems.push(`${id}: passing without a "test" path`);
      else if (!fs.existsSync(path.resolve(root, f.test))) out.problems.push(`${id}: test file not found: ${f.test}`);
      if (!f.evidence) out.problems.push(`${id}: passing without "evidence"`);
    }
    if (['untested', 'blocked', 'excluded'].includes(f.status) && !f.note) {
      out.problems.push(`${id}: ${f.status} needs a "note" saying why`);
    }
  });
  return out;
}

function summary(r) {
  const c = r.counts;
  return `Flows: ${c.passing} passing / ${c.blocked} blocked / ${c.untested} untested / ${c.excluded} excluded / ${c.todo} todo (of ${r.total})`;
}

function check() {
  const found = rest[0] ? { file: path.resolve(rest[0]), root: process.cwd() } : findFlows(process.cwd());
  if (!found || !fs.existsSync(found.file)) {
    console.error('No frontend-flows.json found from here up to the repo root.');
    process.exitCode = 1;
    return;
  }
  const r = inspect(found);
  console.log(summary(r));
  for (const p of r.problems) console.log(`  problem: ${p}`);
  if (r.todo.length) console.log(`  todo: ${r.todo.join(', ')}`);
  if (r.phase === 'review') console.log('  note: phase is "review", so the Stop hook is idle. Set it to "build" when building starts.');
  const complete = !r.problems.length && r.total > 0 && r.counts.passing + r.counts.excluded === r.total;
  console.log(complete ? 'COMPLETE' : 'NOT COMPLETE (only passing and excluded rows count as finished)');
  process.exitCode = complete ? 0 : 1;
}

// ---------- contract action surface ----------

function listJson(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'build-info') listJson(p, out);
    } else if (entry.name.endsWith('.json') && !entry.name.endsWith('.dbg.json')) {
      out.push(p);
    }
  }
  return out;
}

const typeOf = (p) =>
  p.type.startsWith('tuple') ? `(${(p.components || []).map(typeOf).join(',')})${p.type.slice(5)}` : p.type;

function actions() {
  const srcArg = rest.find((a) => a.startsWith('--src='));
  const prefixes = (srcArg ? srcArg.slice(6) : 'src/,contracts/').split(',').filter(Boolean);
  const dirs = rest.filter((a) => !a.startsWith('--'));
  const roots = (dirs.length ? dirs : ['out', 'artifacts']).filter((d) => fs.existsSync(d));
  const byContract = new Map();
  for (const file of roots.flatMap((d) => listJson(d))) {
    if (/\.[ts]\.sol[\\/]/.test(file)) continue; // Foundry tests and scripts
    let j;
    try {
      j = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    if (!j || !Array.isArray(j.abi)) continue;
    const code = typeof j.bytecode === 'string' ? j.bytecode : j.bytecode && j.bytecode.object;
    if (!code || code === '0x') continue; // interfaces and abstract contracts
    const target = j.metadata && j.metadata.settings && j.metadata.settings.compilationTarget;
    const source = j.sourceName || (target && Object.keys(target)[0]) || '';
    if (source && !prefixes.some((p) => source.startsWith(p))) continue; // dependencies
    const fns = j.abi
      .filter((x) => x.type === 'function' && ['nonpayable', 'payable'].includes(x.stateMutability))
      .map((x) => `${x.name}(${(x.inputs || []).map(typeOf).join(',')})${x.stateMutability === 'payable' ? ' payable' : ''}`)
      .sort();
    if (!fns.length) continue;
    const name = j.contractName || path.basename(file, '.json');
    byContract.set(source ? `${name}  [${source}]` : name, fns);
  }
  if (!byContract.size) {
    console.error(
      'No state-changing functions found. Build the contracts first (forge build or hardhat compile), ' +
        'pass the artifacts directory, or set --src=<prefix> if sources are not under src/ or contracts/.',
    );
    process.exitCode = 1;
    return;
  }
  let total = 0;
  for (const name of [...byContract.keys()].sort()) {
    console.log(name);
    for (const fn of byContract.get(name)) console.log(`  ${fn}`);
    total += byContract.get(name).length;
  }
  console.log(`\n${total} state-changing functions in ${byContract.size} contracts. Each one needs a row in frontend-flows.json.`);
}

// ---------- Stop hook ----------

async function readStdin() {
  if (process.stdin.isTTY) return '';
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function hook() {
  let input = {};
  try {
    input = JSON.parse((await readStdin()) || '{}') || {};
  } catch {
    return; // unreadable input: allow the stop
  }
  if (input.stop_hook_active) return; // already sent back once this turn; never loop
  const found = findFlows(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!found) return; // this repo does not use the skill
  const r = inspect(found);
  if (r.phase === 'review') return; // waiting for the user's sign-off
  if (!CLAIM.test(String(input.last_assistant_message || ''))) return; // no finish claim in the final message
  if (!r.todo.length && !r.problems.length) return;
  const lines = [summary(r)];
  if (r.todo.length) lines.push(`Still todo: ${r.todo.join(', ')}`);
  for (const p of r.problems.slice(0, 10)) lines.push(`Problem: ${p}`);
  lines.push(
    'Your last message reads as finished, but frontend-flows.json disagrees. Keep building the todo flows.',
    'If a flow needs something only the user can supply, set it to blocked and put the exact need in "note".',
    'If you could not run its browser test, set it to untested and say why.',
    'Then report the fraction of flows that pass instead of calling the frontend done.',
    'If this turn was not about the frontend, say so and stop.',
  );
  console.log(JSON.stringify({ decision: 'block', reason: lines.join('\n') }));
}

// ---------- entry ----------

if (cmd === 'actions') actions();
else if (cmd === 'check') check();
else if (cmd === 'hook') await hook().catch(() => {});
else {
  console.error('Usage: flows.mjs actions [dir ...] [--src=prefix,...] | check [file] | hook');
  process.exitCode = 1;
}