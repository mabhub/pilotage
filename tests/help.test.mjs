// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Tests of `pilotage.mjs --help`: commands, scan options, and the tools kept outside the skill.
 * Run from the repository root: node --test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(REPO, 'skills', 'pilotage', 'scripts', 'pilotage.mjs');

const run = (args, script = SCRIPT, cwd = os.tmpdir()) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd });

test('--help, -h and help print every command and the scan options on stdout', () => {
  for (const flag of ['--help', '-h', 'help']) {
    const { status, stdout } = run([flag]);
    assert.equal(status, 0, flag);
    for (const word of ['init', 'decision', 'modele', 'reprise', 'contexte', 'point', 'scan', '--profondeur', '--clos', '--short', '--desc', '--group']) {
      assert.match(stdout, new RegExp(word.replace(/-/g, '\\-')), `${flag} : ${word}`);
    }
  }
});

test('scan --help prints the help instead of scanning', () => {
  const { status, stdout } = run(['scan', '--help']);
  assert.equal(status, 0);
  assert.match(stdout, /--profondeur/);
  assert.doesNotMatch(stdout, /Chantiers (sous|de) /);
});

test('help run from a clone gives the path of the tools kept outside the skill', () => {
  const { stdout } = run(['--help']);
  assert.ok(stdout.includes(path.join(REPO, 'scripts', 'cherche.mjs')), stdout);
  assert.ok(stdout.includes(path.join(REPO, 'scripts', 'purge.mjs')), stdout);
});

test('help run from an installed copy names the repository instead of a path', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilotage-help-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(REPO, 'skills', 'pilotage'), path.join(root, 'pilotage'), { recursive: true });
  const { status, stdout } = run(['--help'], path.join(root, 'pilotage', 'scripts', 'pilotage.mjs'));
  assert.equal(status, 0);
  assert.match(stdout, /mabhub\/pilotage/);
  assert.match(stdout, /cherche\.mjs/);
  assert.ok(!stdout.includes(REPO), stdout);
});

test('an unknown command points to --help', () => {
  const { status, stderr } = run(['inconnue']);
  assert.equal(status, 1);
  assert.match(stderr, /--help/);
});
