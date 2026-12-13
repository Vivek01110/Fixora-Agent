import fs from 'node:fs';
import path from 'node:path';
import { ToolPolicyDeniedError } from './types.js';

/**
 * Resolves a relative path inside `sandboxRoot` (and optional subdirectory),
 * blocking null bytes, absolute paths, and `..` or symlink traversal escapes.
 */
export function resolveSafeSandboxPath(
  sandboxRoot: string,
  relativePath: string,
  allowedSubdir?: string,
): string {
  if (!relativePath || relativePath.includes('\0')) {
    throw new ToolPolicyDeniedError('Invalid empty or null-byte path');
  }
  if (path.isAbsolute(relativePath)) {
    throw new ToolPolicyDeniedError('Absolute paths are forbidden; use sandbox-relative paths');
  }

  const resolvedRoot = path.resolve(sandboxRoot);
  const baseDir = allowedSubdir ? path.resolve(resolvedRoot, allowedSubdir) : resolvedRoot;
  const target = path.resolve(baseDir, relativePath);
  const rel = path.relative(baseDir, target);

  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new ToolPolicyDeniedError(`Path traversal blocked: "${relativePath}"`);
  }

  if (fs.existsSync(target)) {
    const realBase = fs.realpathSync(baseDir);
    const realTarget = fs.realpathSync(target);
    const realRel = path.relative(realBase, realTarget);
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
      throw new ToolPolicyDeniedError(`Symlink escape blocked: "${relativePath}"`);
    }
  }

  return target;
}

export function listFilesRecursively(dir: string, extensionFilter?: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursively(full, extensionFilter));
    } else if (!extensionFilter || entry.name.endsWith(extensionFilter)) {
      results.push(full);
    }
  }
  return results;
}
