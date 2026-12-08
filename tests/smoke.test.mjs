import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { inlineEditorStyles } from '../scripts/inline-editor-styles.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const baseline = readFileSync(new URL('../docs/v0.6.sha256', import.meta.url), 'utf8').trim();

test('HTML document has core structure', () => {
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /<html[^>]*lang="ja"/i);
  assert.match(html, /<title>.*会議ノート/i);
});

test('inline JavaScript parses', () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, 'inline scripts must exist');
  for (const [, code] of scripts) new Script(code);
});

test('v0.6 source matches archived baseline', () => {
  const digest = createHash('sha256').update(readFileSync(new URL('fixtures/v0.6.html', import.meta.url))).digest('hex');
  assert.equal(digest, baseline);
});

test('core editor does not depend on build-time handler injection', () => {
  assert.doesNotMatch(html, /\/\* MEETING_EDITOR \*\//);
});

test('build restores both editor styles inline in their original order', async () => {
  const assembled=await inlineEditorStyles(html);
  assert.doesNotMatch(assembled,/<link[^>]+href="src\/styles\//);
  assert.ok(html.includes('<link rel="stylesheet" href="src/styles/editor-base.css">'));
  assert.ok(html.includes('<link rel="stylesheet" id="revised-ui-css" href="src/styles/editor-revised.css">'));
  const base=readFileSync(new URL('../src/styles/editor-base.css',import.meta.url),'utf8');
  const revised=readFileSync(new URL('../src/styles/editor-revised.css',import.meta.url),'utf8');
  assert.ok(assembled.includes('<style>'+base+'</style>'));
  assert.ok(assembled.includes('<style id="revised-ui-css">'+revised+'</style>'));
  assert.ok(assembled.indexOf('<style>'+base)<assembled.indexOf('<style id="revised-ui-css">'));
  await assert.rejects(inlineEditorStyles(html.replace('<link rel="stylesheet" href="src/styles/editor-base.css">','')),/Expected one CSS link/);
});

test('settings UI source is valid classic JavaScript and loaded before editor init',()=>{
 const source=readFileSync(new URL('../src/editor/settings-ui.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 assert.equal(typeof window.KaigiNoteEditorUI.setupRevisedUI,'function');
 const link='<script src="src/editor/settings-ui.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteEditorUI.setupRevisedUI($,document)'));
});

test('marquee controller loads before editor initialization',()=>{
 const source=readFileSync(new URL('../src/editor/marquee-selection.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 assert.equal(typeof window.KaigiNoteMarquee.setupMarqueeSelection,'function');
 const link='<script src="src/editor/marquee-selection.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteMarquee.setupMarqueeSelection('));
});
