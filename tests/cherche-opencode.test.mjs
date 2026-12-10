// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Tests of the OpenCode source of `scripts/cherche.mjs`: sessions stored in a SQLite database
 * (`$XDG_DATA_HOME/opencode/opencode.db`). Every test builds its own database in a throwaway
 * HOME: the user's history is never read.
 * Run from the repository root: node --test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Node 22.8, the minimum supported, has no node:sqlite: the tests are skipped there, not failed.
const sqlite = await import('node:sqlite').catch(() => null);
const SKIP = { skip: sqlite ? false : 'node:sqlite indisponible dans cette version de Node' };

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'cherche.mjs');
const CLEAN_ENV = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => !/^(GIT_|EMAIL$|CLAUDECODE$|CLAUDE_CODE_SESSION_ID$|CLAUDE_CONFIG_DIR$|TZ$|XDG_DATA_HOME$)/.test(key)));

// Subset of the OpenCode v2 schema read by the source, plus a table holding credentials.
const SCHEMA = `
  CREATE TABLE session_v2 (id text PRIMARY KEY, parent_id text, directory text NOT NULL, time_created integer NOT NULL);
  CREATE TABLE session_message (id text PRIMARY KEY, session_id text NOT NULL, type text NOT NULL, seq integer NOT NULL,
    time_created integer NOT NULL, data text NOT NULL);
  CREATE TABLE session_part (message_id text NOT NULL, session_id text NOT NULL, ordinal integer NOT NULL, type text NOT NULL,
    time_created integer NOT NULL, data text NOT NULL, PRIMARY KEY (message_id, ordinal));
  CREATE TABLE account (id text PRIMARY KEY, access_token text NOT NULL);
  INSERT INTO account VALUES ('a1', 'motif JETON');
`;

const ms = iso => Date.parse(iso);

/**
 * Creates a throwaway project folder and an OpenCode database in a throwaway HOME.
 * @param {import('node:test').TestContext} t - test context, used for cleanup
 * @param {string} [schema] - schema to create instead of SCHEMA
 * @returns {object} sandbox helpers
 */
const sandbox = (t, schema = SCHEMA) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pilotage-cherche-oc-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const project = path.join(tmp, 'foo');
  fs.mkdirSync(project);
  const dbDir = path.join(tmp, '.local', 'share', 'opencode');
  fs.mkdirSync(dbDir, { recursive: true });
  const db = new sqlite.DatabaseSync(path.join(dbDir, 'opencode.db'));
  db.exec(schema);
  let seq = 0;
  /**
   * Adds a session and its messages.
   * @param {string} id - session id
   * @param {string} directory - session folder
   * @param {Array<{type: string, at: string, data?: object, parts?: Array<{type: string, data: object}>}>} messages - messages
   * @param {string|null} [parent] - parent session id (subagent)
   */
  const session = (id, directory, messages, parent = null) => {
    db.prepare('INSERT INTO session_v2 VALUES (?, ?, ?, ?)').run(id, parent, directory, ms(messages[0].at));
    for (const { type, at, data = {}, parts = [] } of messages) {
      const messageId = `msg_${++seq}`;
      db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)')
        .run(messageId, id, type, seq, ms(at), JSON.stringify({ time: { created: ms(at) }, ...data }));
      parts.forEach((part, ordinal) => db.prepare('INSERT INTO session_part VALUES (?, ?, ?, ?, ?, ?)')
        .run(messageId, id, ordinal, part.type, ms(at), JSON.stringify({ type: part.type, ...part.data })));
    }
  };
  const run = args => spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: project, encoding: 'utf8', env: { ...CLEAN_ENV, HOME: tmp, CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), TZ: 'Europe/Paris' },
  });
  t.after(() => db.close());
  return { tmp, project, session, run };
};

const user = (at, text) => ({ type: 'user', at, data: { text, files: [], agents: [] } });
const assistant = (at, parts) => ({ type: 'assistant', at, data: { content: [] }, parts });

test('shows user text and assistant text parts, counts reasoning and tool parts without showing them', SKIP, t => {
  const s = sandbox(t);
  s.session('ses_0123456789abcdef', s.project, [
    user('2026-11-22T10:00:00.000Z', 'pourquoi motif ?'),
    assistant('2026-11-22T10:05:00.000Z', [
      { type: 'reasoning', data: { text: 'motif PENSEE' } },
      { type: 'tool', data: { tool: 'bash', state: { output: 'motif SORTIE' } } },
      { type: 'text', data: { text: 'motif expliqué' } },
    ]),
    { type: 'idle', at: '2026-11-22T10:06:00.000Z', data: { outcome: 'motif FIN' } },
  ]);
  const res = s.run(['motif']);
  assert.equal(res.status, 0, res.stderr);
  for (const hidden of ['PENSEE', 'SORTIE', 'FIN', 'JETON']) assert.ok(!res.stdout.includes(hidden), res.stdout);
  assert.match(res.stdout, /^ses_01234567 · 2026-11-22 · OpenCode · 2 occurrence\(s\), 3 dans des blocs non affichés$/m);
  assert.match(res.stdout, /^ {2}11:00 user : pourquoi motif \?$/m);
  assert.match(res.stdout, /^ {2}11:05 assistant : motif expliqué$/m);
});

test('searches sessions of the project and its subfolders only, unless --session names one', SKIP, t => {
  const s = sandbox(t);
  const hit = [user('2026-11-22T10:00:00.000Z', 'motif')];
  s.session('ses_own', s.project, hit);
  s.session('ses_sub', path.join(s.project, 'bar'), hit);
  s.session('ses_sibling', path.join(s.tmp, 'foo-bar'), hit);
  s.session('ses_other', path.join(s.tmp, 'autre'), hit);
  const res = s.run(['motif']);
  assert.match(res.stdout, /^ses_own /m);
  assert.match(res.stdout, /^ses_sub /m);
  assert.doesNotMatch(res.stdout, /ses_sibling|ses_other/);
  const named = s.run(['motif', '--session', 'ses_oth']);
  assert.match(named.stdout, /^ses_other /m);
  assert.doesNotMatch(named.stdout, /ses_own/);
});

test('subagent sessions join their parent with --sous-agents only', SKIP, t => {
  const s = sandbox(t);
  s.session('ses_parent', s.project, [user('2026-11-22T10:00:00.000Z', 'rien')]);
  s.session('ses_child', s.project, [assistant('2026-11-22T10:01:00.000Z', [{ type: 'text', data: { text: 'motif AGENT' } }])], 'ses_parent');
  assert.match(s.run(['motif']).stdout, /Aucune occurrence/);
  const res = s.run(['motif', '--sous-agents']);
  assert.match(res.stdout, /^ses_parent /m);
  assert.match(res.stdout, /assistant \(sous-agent\) : motif AGENT/);
});

test('an unknown schema is reported and the other sources still run', SKIP, t => {
  const s = sandbox(t, 'CREATE TABLE autre (x text);');
  const res = s.run(['motif']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stderr, /OpenCode : schéma non reconnu/);
  assert.match(res.stdout, /Aucune occurrence/);
});

test('--agent limits the search to one source', SKIP, t => {
  const s = sandbox(t);
  s.session('ses_own', s.project, [user('2026-11-22T10:00:00.000Z', 'motif')]);
  assert.match(s.run(['motif', '--agent', 'claude-code']).stdout, /Aucune occurrence/);
  assert.match(s.run(['motif', '--agent', 'opencode']).stdout, /^ses_own /m);
  assert.equal(s.run(['motif', '--agent', 'inconnu']).status, 2);
});
