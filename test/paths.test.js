import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { workspaceDirectory, workspaceFile } from '../src/paths.js';

test('configured data paths stay under their canonical workspace', t => {
  const root = mkdtempSync(join(tmpdir(), 'omega-paths-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'tasks.json');
  writeFileSync(file, '[]');
  assert.equal(readFileSync(workspaceFile('tasks.json', root), 'utf8'), '[]');
  assert.equal(workspaceDirectory('runs/watch/drill', root), join(root, 'runs', 'watch', 'drill'));
  assert.throws(() => workspaceFile('../tasks.json', root), /inside the project workspace/);
  assert.throws(() => workspaceDirectory('../private-data', root), /inside the project workspace/);
  assert.throws(() => workspaceDirectory(root, root), /inside the project workspace/);
  assert.throws(() => workspaceFile('missing.json', root));

  const outside = mkdtempSync(join(tmpdir(), 'omega-outside-'));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  const link = join(root, 'linked');
  try {
    writeFileSync(join(outside, 'secret.json'), '{}');
    symlinkSync(outside, link, 'junction');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return;
    throw error;
  }
  assert.throws(() => workspaceFile('linked/secret.json', root), /inside the project workspace/);
  assert.throws(() => workspaceDirectory('linked/nested', root), /inside the project workspace/);
});
