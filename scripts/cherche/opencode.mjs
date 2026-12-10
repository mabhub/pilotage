// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * OpenCode source for cherche.mjs: sessions stored in a SQLite database,
 * `$XDG_DATA_HOME/opencode/opencode.db` (`~/.local/share/opencode/opencode.db` by default).
 *
 * The same database holds account tokens and credentials: only the session tables (session_v2,
 * session_message, session_part) are queried, read-only. node:sqlite is loaded only when the
 * database exists, so that the other sources run on a Node without it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const label = 'OpenCode';

const SESSIONS = 'SELECT id, parent_id, directory FROM session_v2';
const MESSAGES = 'SELECT id, session_id, type, time_created, data FROM session_message ORDER BY session_id, seq';
const PARTS = 'SELECT message_id, type, data FROM session_part ORDER BY message_id, ordinal';

/**
 * @param {string} message - notice for stderr
 * @returns {never[]} no session
 */
const skip = message => {
  process.stderr.write(`OpenCode : ${message}, source ignorée.\n`);
  return [];
};

const parse = text => {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

/**
 * Normalizes a message. User messages show their text; assistant messages show their text parts
 * (or, without parts, the text items of their content) and hide the others (reasoning, tools…);
 * any other message is hidden whole.
 * @param {{type: string, time_created: number, data: string}} message - session_message row
 * @param {Array<{type: string, data: string}>} parts - its session_part rows, in order
 * @param {boolean} subagent - message of a subagent session
 * @returns {import('../cherche.mjs').Entry} normalized entry
 */
const normalize = (message, parts, subagent) => {
  const timestamp = new Date(Number(message.time_created));
  const data = parse(message.data);
  if (message.type === 'user') {
    const { text, time, ...rest } = data;
    return { timestamp, role: 'user', subagent, shown: typeof text === 'string' ? [text] : [], hidden: [JSON.stringify(rest)] };
  }
  if (message.type !== 'assistant') return { timestamp, role: null, subagent, shown: [], hidden: [message.data] };
  const items = parts.length > 0 ? parts.map(part => ({ type: part.type, ...parse(part.data) }))
    : Array.isArray(data.content) ? data.content : [];
  const isText = item => item.type === 'text' && typeof item.text === 'string';
  return {
    timestamp, role: 'assistant', subagent,
    shown: items.filter(isText).map(item => item.text),
    hidden: items.filter(item => !isText(item)).map(item => JSON.stringify(item)),
  };
};

/**
 * @param {import('../cherche.mjs').Scope} scope - search scope
 * @returns {Promise<import('../cherche.mjs').Session[]>} sessions
 */
export const sessions = async ({ inside, session, subagents }) => {
  const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const file = path.join(dataHome, 'opencode', 'opencode.db');
  if (!fs.existsSync(file)) return [];
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch {
    return skip('base présente mais node:sqlite indisponible dans cette version de Node');
  }
  let rows;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    rows = { sessions: db.prepare(SESSIONS).all(), messages: db.prepare(MESSAGES).all(), parts: db.prepare(PARTS).all() };
  } catch {
    return skip('schéma non reconnu (tables session_v2, session_message, session_part attendues)');
  } finally {
    db.close();
  }
  const group = (list, key) => Map.groupBy(list, item => item[key]);
  const partsOf = group(rows.parts, 'message_id');
  const messagesOf = group(rows.messages, 'session_id');
  const childrenOf = group(rows.sessions.filter(row => row.parent_id), 'parent_id');
  const entriesOf = (id, subagent) => (messagesOf.get(id) ?? [])
    .map(message => normalize(message, partsOf.get(message.id) ?? [], subagent));
  const descendants = id => (childrenOf.get(id) ?? []).flatMap(child => [child.id, ...descendants(child.id)]);
  return rows.sessions
    .filter(row => !row.parent_id)
    .filter(row => (session ? row.id.startsWith(session) : inside(row.directory)))
    .map(row => ({
      id: row.id.slice(0, 12),
      size: null,
      entries: [
        ...entriesOf(row.id, false),
        ...(subagents ? descendants(row.id).flatMap(id => entriesOf(id, true)) : []),
      ],
    }));
};
