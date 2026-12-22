import { mkdirSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

function isWithin(root, path) {
  const rel = relative(root, path);
  return rel.length > 0 && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function assertWithin(root, candidate) {
  if (!isWithin(root, candidate)) throw new Error('Configured paths must stay inside the project workspace');
}

export function workspaceDirectory(candidate, workspaceRoot = process.cwd()) {
  const root = realpathSync(workspaceRoot);
  const target = resolve(root, candidate);
  assertWithin(root, target);
  const segments = relative(root, target).split(sep);
  let current = root;
  for (const segment of segments) {
    const next = join(current, segment);
    try {
      mkdirSync(next, { mode: 0o700 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    current = realpathSync(next);
    assertWithin(root, current);
  }
  return current;
}

export function workspaceFile(candidate, workspaceRoot = process.cwd()) {
  const root = realpathSync(workspaceRoot);
  const target = resolve(root, candidate);
  assertWithin(root, target);
  const canonical = realpathSync(target);
  assertWithin(root, canonical);
  return canonical;
}
