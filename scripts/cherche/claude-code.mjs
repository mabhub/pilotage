// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Claude Code source for cherche.mjs: one JSONL transcript per session under
 * `$CLAUDE_CONFIG_DIR/projects/<slug of the start folder>/`, subagents in `<session>/subagents/`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const label = 'Claude Code';

const projectSlug = dir => dir.replace(/[^a-zA-Z0-9]/g, '-');

/**
 * @param {string} file - transcript
 * @returns {object[]} parsed entries, malformed lines skipped
 */
const readLines = file => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(line => {
  try {
    return [JSON.parse(line)];
  } catch {
    return [];
  }
});

/**
 * Normalizes an entry. User and assistant entries yield their text blocks as shown text and their
 * other blocks (tool calls, tool results, thinking) as hidden text; any other entry is hidden whole.
 * @param {object} entry - transcript entry
 * @param {boolean} subagent - entry of a subagent transcript
 * @returns {import('../cherche.mjs').Entry} normalized entry
 */
const normalize = (entry, subagent) => {
  const timestamp = typeof entry.timestamp === 'string' ? new Date(entry.timestamp) : null;
  if (entry.type !== 'user' && entry.type !== 'assistant') {
    return { timestamp, role: null, shown: [], hidden: [JSON.stringify(entry)], subagent };
  }
  const content = entry.message?.content;
  const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : [];
  const isText = block => block.type === 'text' && typeof block.text === 'string';
  return {
    timestamp, role: entry.type, subagent,
    shown: blocks.filter(isText).map(block => block.text),
    hidden: blocks.filter(block => !isText(block)).map(block => JSON.stringify(block)),
  };
};

/**
 * @param {string} file - session transcript
 * @returns {object[]} raw entries of its subagent transcripts
 */
const subagentLines = file => {
  const dir = path.join(file.replace(/\.jsonl$/, ''), 'subagents');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => name.endsWith('.jsonl')).flatMap(name => readLines(path.join(dir, name)));
};

/**
 * Sessions to search. By default those of the project root, the cwd and every project folder below the
 * root; a folder reached only through the slug prefix counts when its recorded cwd lies inside the root
 * (`foo-bar` and `foo/bar` share a slug). With a session id, every project folder is searched: the id is
 * explicit, and a session started elsewhere is filed elsewhere.
 * @param {import('../cherche.mjs').Scope} scope - search scope
 * @returns {import('../cherche.mjs').Session[]} sessions
 */
export const sessions = ({ root, inside, session, subagents }) => {
  const projectsDir = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'projects');
  if (!fs.existsSync(projectsDir)) return [];
  const exactSlugs = new Set([projectSlug(root), projectSlug(process.cwd())]);
  return fs.readdirSync(projectsDir, { withFileTypes: true })
    .filter(dirent => dirent.isDirectory())
    .map(dirent => dirent.name)
    .filter(name => session || exactSlugs.has(name) || name.startsWith(`${projectSlug(root)}-`))
    .flatMap(name => fs.readdirSync(path.join(projectsDir, name))
      .filter(file => file.endsWith('.jsonl') && (!session || file.startsWith(session)))
      .map(file => ({ file: path.join(projectsDir, name, file), exact: Boolean(session) || exactSlugs.has(name) })))
    .map(({ file, exact }) => ({ file, exact, lines: readLines(file) }))
    .filter(({ exact, lines }) => exact || inside(lines.find(line => line.cwd)?.cwd))
    .map(({ file, lines }) => ({
      id: path.basename(file, '.jsonl').slice(0, 8),
      size: fs.statSync(file).size,
      entries: [
        ...lines.map(line => normalize(line, false)),
        ...(subagents ? subagentLines(file).map(line => normalize(line, true)) : []),
      ],
    }));
};
