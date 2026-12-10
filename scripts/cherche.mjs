#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * cherche — finds a pattern in the session histories that coding agents keep for the current
 * project, to recover what a session's tracking summed up or left out. Run from the project root, by
 * the user or by the agent at the user's request; never installed with the skill:
 *
 *   node <clone>/scripts/cherche.mjs <motif> [--agent <nom>] [--session <id>] [--depuis AAAA-MM-JJ]
 *        [--role user|assistant] [--extraits N] [--largeur N] [--sous-agents]
 *
 * Each agent stores its history its own way (JSONL files, SQLite database…): a source module under
 * cherche/ turns it into sessions of normalized entries (see the Entry type). This file holds what
 * does not depend on the agent: pattern, filters, excerpts, output cap.
 *
 * Only the shown text of an entry (text written by the user or the assistant) is printed. Hidden
 * text (tool calls, tool results, thinking, other records) is only counted: it holds raw command
 * outputs and web pages, where secrets and third-party text live. This lowers the risk of printing a
 * secret without removing it.
 * Output is French (user-facing).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { parseArgs } from 'node:util';
import * as claudeCode from './cherche/claude-code.mjs';
import * as opencode from './cherche/opencode.mjs';

/**
 * @typedef {object} Entry
 * @property {Date|null} timestamp - when it was written
 * @property {'user'|'assistant'|null} role - author; null for records that are neither
 * @property {string[]} shown - text written by the user or the assistant, printable
 * @property {string[]} hidden - anything else, never printed, only searched and counted
 * @property {boolean} subagent - entry of a subagent working for the session
 */
/**
 * @typedef {object} Session
 * @property {string} id - short id, as written in journal headers
 * @property {number|null} size - size in bytes, when the session has its own file
 * @property {Entry[]} entries - entries in order
 */
/**
 * @typedef {object} Scope
 * @property {string} root - project root
 * @property {(dir: unknown) => boolean} inside - whether a folder lies inside the root
 * @property {string} [session] - session id or prefix: search every project
 * @property {boolean} subagents - include subagent entries
 */

/** Sources by `--agent` name. Each exports `label` and `sessions(scope)`, sync or async. */
const SOURCES = { 'claude-code': claudeCode, opencode };

const USAGE = 'Usage : node <clone>/scripts/cherche.mjs <motif> '
  + `[--agent ${Object.keys(SOURCES).join('|')}] [--session <id>] [--depuis AAAA-MM-JJ] `
  + '[--role user|assistant] [--extraits N] [--largeur N] [--sous-agents]';
const OUTPUT_BUDGET = 25_000;
const ALERT = 'ALERTE : sortie coupée ; affiner le motif ou ajouter --session, --depuis, --extraits.';
// C0 and C1 control characters: a history quotes third-party text, no escape sequence must reach the terminal.
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/g;

/**
 * @param {string} message - error shown on stderr
 * @returns {never}
 */
const fail = message => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};

/** @returns {object} command line options */
const readOptions = () => {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        agent: { type: 'string' }, session: { type: 'string' }, depuis: { type: 'string' }, role: { type: 'string' },
        extraits: { type: 'string', default: '8' }, largeur: { type: 'string', default: '160' },
        'sous-agents': { type: 'boolean', default: false },
      },
    });
  } catch {
    fail(USAGE);
  }
  const { positionals, values } = parsed;
  const positive = value => /^[1-9]\d*$/.test(value) ? Number(value) : fail(USAGE);
  if (positionals.length !== 1) fail(USAGE);
  if (values.agent && !Object.hasOwn(SOURCES, values.agent)) fail(USAGE);
  if (values.role && !['user', 'assistant'].includes(values.role)) fail(USAGE);
  if (values.depuis && !/^\d{4}-\d{2}-\d{2}$/.test(values.depuis)) fail(USAGE);
  if (values.session && !/^[0-9a-zA-Z_-]+$/.test(values.session)) fail(USAGE);
  let pattern;
  try {
    pattern = new RegExp(positionals[0], 'gi');
  } catch {
    fail('motif invalide (expression régulière JavaScript attendue)');
  }
  return {
    pattern, agent: values.agent, session: values.session, since: values.depuis, role: values.role,
    excerpts: positive(values.extraits), width: positive(values.largeur), subagents: values['sous-agents'],
  };
};

/** @returns {string} git top level of the cwd, or the cwd outside a repository */
const projectRoot = () => {
  const res = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout.trim() : process.cwd();
};

const localDate = date => date.toLocaleDateString('sv-SE');
const localTime = date => date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const count = (text, pattern) => text.match(pattern)?.length ?? 0;

/**
 * @param {string} text - shown text
 * @param {RegExp} pattern - search pattern
 * @param {number} width - excerpt width
 * @returns {string} one-line excerpt around the first match
 */
const excerpt = (text, pattern, width) => {
  const flat = text.replace(/\s+/g, ' ').replace(CONTROL_RE, '');
  const first = new RegExp(pattern.source, 'i').exec(flat);
  const start = Math.max(0, first.index + Math.floor(first[0].length / 2) - Math.floor(width / 2));
  const end = Math.min(flat.length, start + width);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
};

/**
 * Report for one session, or null without any match.
 * @param {Session} session - normalized session
 * @param {string} agent - source label
 * @param {object} options - search options
 * @returns {string[]|null} header and excerpt lines
 */
const report = (session, agent, options) => {
  const selected = session.entries.filter(entry => {
    if (options.since && (!entry.timestamp || localDate(entry.timestamp) < options.since)) return false;
    return !options.role || entry.role === options.role;
  });
  let shown = 0;
  let hidden = 0;
  const excerpts = [];
  for (const entry of selected) {
    hidden += entry.hidden.reduce((sum, text) => sum + count(text, options.pattern), 0);
    for (const text of entry.shown) {
      const n = count(text, options.pattern);
      if (n === 0) continue;
      shown += n;
      const time = entry.timestamp ? localTime(entry.timestamp) : '--:--';
      const who = `${entry.role ?? '?'}${entry.subagent ? ' (sous-agent)' : ''}`;
      excerpts.push(`  ${time} ${who} : ${excerpt(text, options.pattern, options.width)}`);
    }
  }
  if (shown + hidden === 0) return null;
  const first = session.entries.find(entry => entry.timestamp)?.timestamp;
  const size = session.size === null ? [] : [`${Math.max(1, Math.round(session.size / 1024))} Ko`];
  const counts = `${shown} occurrence(s)${hidden ? `, ${hidden} dans des blocs non affichés` : ''}`;
  const left = excerpts.length - options.excerpts;
  return [
    [session.id, first ? localDate(first) : '?', agent, ...size, counts].join(' · '),
    ...excerpts.slice(0, options.excerpts),
    ...(left > 0 ? [`  … ${left} autre(s)`] : []),
  ];
};

/**
 * Joins the lines within OUTPUT_BUDGET, with an alert first when some are dropped.
 * @param {string[]} lines - output lines
 * @returns {string} output
 */
const capped = lines => {
  const full = `${lines.join('\n')}\n`;
  if (full.length <= OUTPUT_BUDGET) return full;
  const kept = [ALERT];
  let size = ALERT.length + 1;
  for (const line of lines) {
    if (size + line.length + 1 > OUTPUT_BUDGET) break;
    kept.push(line);
    size += line.length + 1;
  }
  return `${kept.join('\n')}\n`;
};

const options = readOptions();
const root = projectRoot();
const scope = {
  root, session: options.session, subagents: options.subagents,
  inside: dir => typeof dir === 'string' && (dir === root || dir.startsWith(root.endsWith(path.sep) ? root : root + path.sep)),
};
const names = options.agent ? [options.agent] : Object.keys(SOURCES);
const found = (await Promise.all(names.map(async name => (await SOURCES[name].sessions(scope))
  .map(session => ({ session, agent: SOURCES[name].label }))))).flat();
const firstTime = ({ session }) => session.entries.find(entry => entry.timestamp)?.timestamp.getTime() ?? 0;
const reports = found
  .toSorted((a, b) => firstTime(a) - firstTime(b))
  .map(({ session, agent }) => report(session, agent, options))
  .filter(Boolean);
process.stdout.write(reports.length === 0 ? 'Aucune occurrence.\n' : capped(reports.flatMap((lines, i) => (i ? ['', ...lines] : lines))));
