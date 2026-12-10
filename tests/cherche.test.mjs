// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Tests of `scripts/cherche.mjs` with its Claude Code source, and of what all sources share.
 * Every test runs in a throwaway folder with its own Claude config folder: the user's
 * transcripts are never read.
 * Run from the repository root: node --test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'cherche.mjs');
const CLEAN_ENV = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => !/^(GIT_|EMAIL$|CLAUDECODE$|CLAUDE_CODE_SESSION_ID$|CLAUDE_CONFIG_DIR$|TZ$|XDG_DATA_HOME$)/.test(key)));

const text = value => ({ type: 'text', text: value });

/**
 * Creates a throwaway project folder (not a git repository) and an empty Claude config folder.
 * @param {import('node:test').TestContext} t - test context, used for cleanup
 * @returns {object} sandbox helpers
 */
const sandbox = t => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pilotage-cherche-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const project = path.join(tmp, 'foo');
  fs.mkdirSync(project);
  const config = path.join(tmp, 'claude');
  const env = { ...CLEAN_ENV, HOME: tmp, CLAUDE_CONFIG_DIR: config, TZ: 'Europe/Paris' };
  const slugDir = cwd => path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  /**
   * Writes a transcript recorded as started in `cwd`.
   * @param {string} cwd - session folder
   * @param {string} id - session id
   * @param {Array<object>} entries - entries, `cwd` added to each
   * @param {string} [sub] - subagent file name: writes under `<id>/subagents/`
   */
  const transcript = (cwd, id, entries, sub) => {
    const dir = sub ? path.join(slugDir(cwd), id, 'subagents') : slugDir(cwd);
    fs.mkdirSync(dir, { recursive: true });
    const lines = entries.map(entry => JSON.stringify({ cwd, ...entry }));
    fs.writeFileSync(path.join(dir, sub ?? `${id}.jsonl`), `${lines.join('\n')}\n`);
  };
  const run = args => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: project, env, encoding: 'utf8' });
  return { tmp, project, transcript, run };
};

const said = (role, timestamp, content) => ({ type: role, timestamp, message: { role, content } });

test('shows matching assistant text at local time under a session header', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12-3456', [
    said('user', '2026-11-22T10:00:00.000Z', 'pourquoi E004 ?'),
    said('assistant', '2026-11-22T10:05:00.000Z', [text('E004 vient de la purge.')]),
  ]);
  const res = s.run(['e004']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /^abcdef12 · 2026-11-22 · .* · 2 occurrence/m);
  assert.match(res.stdout, /^ {2}11:00 user : .*pourquoi E004 \?/m);
  assert.match(res.stdout, /^ {2}11:05 assistant : .*E004 vient de la purge\./m);
});

test('never shows tool calls, tool results or thinking, but counts their matches', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [
    said('assistant', '2026-11-22T10:00:00.000Z', [
      { type: 'thinking', thinking: 'E004 PENSEE' },
      { type: 'tool_use', id: 'u1', name: 'Bash', input: { command: 'echo E004 COMMANDE' } },
    ]),
    said('user', '2026-11-22T10:00:01.000Z', [
      { type: 'tool_result', tool_use_id: 'u1', content: [text('E004 SORTIE')] },
    ]),
    { type: 'api-request-blob', body: 'E004 BLOB' },
    said('assistant', '2026-11-22T10:00:02.000Z', [text('E004 visible')]),
  ]);
  const res = s.run(['E004']);
  assert.equal(res.status, 0, res.stderr);
  for (const hidden of ['PENSEE', 'COMMANDE', 'SORTIE', 'BLOB']) assert.ok(!res.stdout.includes(hidden), res.stdout);
  assert.match(res.stdout, /E004 visible/);
  assert.match(res.stdout, /1 occurrence\(s\), 4 dans des blocs non affichés/);
});

test('searches only the project, a subfolder session included, not a sibling sharing the slug prefix', t => {
  const s = sandbox(t);
  const hit = said('assistant', '2026-11-22T10:00:00.000Z', [text('motif ici')]);
  s.transcript(s.project, 'own00000', [hit]);
  s.transcript(path.join(s.project, 'bar'), 'sub00000', [hit]);
  s.transcript(path.join(s.tmp, 'foo-bar'), 'sibling0', [hit]);
  s.transcript(path.join(s.tmp, 'autre'), 'other000', [hit]);
  const res = s.run(['motif']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /^own00000 /m);
  assert.match(res.stdout, /^sub00000 /m);
  assert.doesNotMatch(res.stdout, /sibling0|other000/);
});

test('--session finds the session by id prefix in any project folder', t => {
  const s = sandbox(t);
  const hit = said('assistant', '2026-11-22T10:00:00.000Z', [text('motif ici')]);
  s.transcript(s.project, 'own00000', [hit]);
  s.transcript(path.join(s.tmp, 'autre'), 'other000-full-id', [hit]);
  const res = s.run(['motif', '--session', 'other000']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /^other000 /m);
  assert.doesNotMatch(res.stdout, /own00000/);
});

test('--role and --depuis filter the matches', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [
    said('user', '2026-11-20T10:00:00.000Z', [text('motif ANCIEN')]),
    said('user', '2026-11-22T10:00:00.000Z', [text('motif RECENT')]),
    said('assistant', '2026-11-22T10:00:01.000Z', [text('motif REPONSE')]),
  ]);
  const res = s.run(['motif', '--role', 'user', '--depuis', '2026-11-21']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /RECENT/);
  assert.doesNotMatch(res.stdout, /ANCIEN|REPONSE/);
});

test('--sous-agents adds the subagent transcripts of the session', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [said('user', '2026-11-22T10:00:00.000Z', 'rien')]);
  s.transcript(s.project, 'abcdef12', [said('assistant', '2026-11-22T10:01:00.000Z', [text('motif AGENT')])], 'agent-1.jsonl');
  assert.doesNotMatch(s.run(['motif']).stdout, /AGENT/);
  const res = s.run(['motif', '--sous-agents']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /AGENT/);
});

test('--extraits caps the excerpts per session and says how many are left', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [1, 2, 3].map(n => said('user', `2026-11-22T10:0${n}:00.000Z`, `motif ${n}`)));
  const res = s.run(['motif', '--extraits', '2']);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.split('\n').filter(line => line.startsWith('  ')).length, 3);
  assert.match(res.stdout, /^ {2}… 1 autre\(s\)/m);
});

test('--largeur bounds the excerpt around the match', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [said('user', '2026-11-22T10:00:00.000Z', `${'a'.repeat(500)} motif ${'b'.repeat(500)}`)]);
  const res = s.run(['motif', '--largeur', '40']);
  const line = res.stdout.split('\n').find(l => l.includes('motif'));
  assert.ok(line.length < 80, line);
});

test('control characters are removed from excerpts', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [said('user', '2026-11-22T10:00:00.000Z', 'motif \u001b[31mrouge\u0007')]);
  const res = s.run(['motif']);
  assert.ok(!/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(res.stdout), JSON.stringify(res.stdout));
  assert.match(res.stdout, /\[31mrouge/);
});

test('the output is capped with an alert', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', Array.from({ length: 400 }, () => said('user', '2026-11-22T10:00:00.000Z', `motif ${'x'.repeat(150)}`)));
  const res = s.run(['motif', '--extraits', '1000']);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(res.stdout.length <= 25_000, String(res.stdout.length));
  assert.match(res.stdout, /^ALERTE/m);
});

test('a pattern is required, and an invalid one is refused', t => {
  const s = sandbox(t);
  for (const args of [[], ['--session', 'abc'], ['(']]) {
    const res = s.run(args);
    assert.equal(res.status, 2, JSON.stringify(args));
    assert.match(res.stderr, /Usage|motif invalide/);
  }
});

test('no match says so', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [said('user', '2026-11-22T10:00:00.000Z', 'rien')]);
  const res = s.run(['motif']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /Aucune occurrence/);
});

test('--session skips plain files in the projects folder', t => {
  const s = sandbox(t);
  s.transcript(s.project, 'abcdef12', [said('user', '2026-11-22T10:00:00.000Z', 'motif')]);
  fs.writeFileSync(path.join(s.tmp, 'claude', 'projects', 'archive.tar.gz'), '');
  const res = s.run(['motif', '--session', 'abcdef12']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /^abcdef12 /m);
});
