import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { listFilesRecursively, resolveSafeSandboxPath } from './sandbox-fs.js';
import type { ToolDefinition } from './types.js';

const searchMatchSchema = z.object({
  file: z.string(),
  line: z.number().int().positive(),
  snippet: z.string(),
});

export function createFilesystemTools(sandboxRoot: string): ToolDefinition[] {
  const searchLogs: ToolDefinition = {
    name: 'search_logs',
    description: 'Search structured sandbox log files under logs/ by keyword.',
    inputSchema: z.object({
      query: z.string().min(1),
      limit: z.number().int().min(1).max(30).default(15),
    }),
    outputSchema: z.object({ matches: z.array(searchMatchSchema) }),
    riskLevel: 'low',
    allowedRoles: ['agent', 'engineer', 'product_manager', 'admin'],
    timeoutMs: 3000,
    execute: async ({ query, limit }) => {
      const logsDir = resolveSafeSandboxPath(sandboxRoot, '.', 'logs');
      const files = listFilesRecursively(logsDir);
      const q = query.toLowerCase();
      const matches: Array<{ file: string; line: number; snippet: string }> = [];

      for (const file of files) {
        const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
        for (let i = 0; i < lines.length && matches.length < limit; i += 1) {
          const text = lines[i] ?? '';
          if (text.toLowerCase().includes(q)) {
            matches.push({
              file: path.relative(sandboxRoot, file).replace(/\\/g, '/'),
              line: i + 1,
              snippet: text.slice(0, 400),
            });
          }
        }
      }
      return { matches };
    },
  };

  const searchCode: ToolDefinition = {
    name: 'search_code',
    description: 'Search sandbox source files under src/ for symbols, SQL, or logic.',
    inputSchema: z.object({
      query: z.string().min(1),
      limit: z.number().int().min(1).max(30).default(15),
    }),
    outputSchema: z.object({ matches: z.array(searchMatchSchema) }),
    riskLevel: 'low',
    allowedRoles: ['agent', 'engineer', 'product_manager', 'admin'],
    timeoutMs: 3000,
    execute: async ({ query, limit }) => {
      const srcDir = resolveSafeSandboxPath(sandboxRoot, '.', 'src');
      const files = listFilesRecursively(srcDir, '.ts');
      const q = query.toLowerCase();
      const matches: Array<{ file: string; line: number; snippet: string }> = [];

      for (const file of files) {
        const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
        for (let i = 0; i < lines.length && matches.length < limit; i += 1) {
          const text = lines[i] ?? '';
          if (text.toLowerCase().includes(q)) {
            matches.push({
              file: path.relative(sandboxRoot, file).replace(/\\/g, '/'),
              line: i + 1,
              snippet: text.trim().slice(0, 300),
            });
          }
        }
      }
      return { matches };
    },
  };

  const readFileTool: ToolDefinition = {
    name: 'read_file',
    description: 'Read a bounded line range of a file inside the sandbox repository.',
    inputSchema: z.object({
      path: z.string().min(1),
      startLine: z.number().int().min(1).default(1),
      endLine: z.number().int().min(1).max(500).default(120),
    }),
    outputSchema: z.object({
      path: z.string(),
      content: z.string(),
      totalLines: z.number().int().nonnegative(),
    }),
    riskLevel: 'low',
    allowedRoles: ['agent', 'engineer', 'product_manager', 'admin'],
    timeoutMs: 3000,
    execute: async ({ path: relPath, startLine, endLine }) => {
      const safePath = resolveSafeSandboxPath(sandboxRoot, relPath);
      const lines = fs.readFileSync(safePath, 'utf8').split(/\r?\n/);
      const boundedEnd = Math.min(endLine, startLine + 119, lines.length);
      return {
        path: relPath,
        content: lines.slice(startLine - 1, boundedEnd).join('\n'),
        totalLines: lines.length,
      };
    },
  };

  const readConfig: ToolDefinition = {
    name: 'read_config',
    description: 'Read a JSON configuration file inside sandbox config/.',
    inputSchema: z.object({
      fileName: z.string().min(1).default('calling-rules.json'),
    }),
    outputSchema: z.object({
      fileName: z.string(),
      config: z.record(z.unknown()),
    }),
    riskLevel: 'low',
    allowedRoles: ['agent', 'engineer', 'product_manager', 'approver', 'admin'],
    timeoutMs: 3000,
    execute: async ({ fileName }) => {
      const safePath = resolveSafeSandboxPath(sandboxRoot, fileName, 'config');
      const parsed = JSON.parse(fs.readFileSync(safePath, 'utf8')) as Record<string, unknown>;
      return { fileName, config: parsed };
    },
  };

  const searchDocs: ToolDefinition = {
    name: 'search_docs',
    description: 'Search business rules and documentation in sandbox docs/ (read-only knowledge).',
    inputSchema: z.object({
      query: z.string().min(1),
    }),
    outputSchema: z.object({
      matches: z.array(
        z.object({
          file: z.string(),
          excerpt: z.string(),
          isCompliancePolicy: z.boolean(),
          readOnlyKnowledge: z.literal(true),
        }),
      ),
    }),
    riskLevel: 'low',
    allowedRoles: ['agent', 'engineer', 'product_manager', 'approver', 'admin'],
    timeoutMs: 3000,
    execute: async ({ query }) => {
      const docsDir = resolveSafeSandboxPath(sandboxRoot, '.', 'docs');
      const files = listFilesRecursively(docsDir, '.md');
      const q = query.toLowerCase();
      const matches: Array<{
        file: string;
        excerpt: string;
        isCompliancePolicy: boolean;
        readOnlyKnowledge: true;
      }> = [];

      for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        if (content.toLowerCase().includes(q) || q === '*') {
          const isCompliancePolicy =
            /rbi|fair practices|compliance|8 am|7 pm|08:00|19:00/i.test(content);
          matches.push({
            file: path.relative(sandboxRoot, file).replace(/\\/g, '/'),
            excerpt: content.slice(0, 1200),
            isCompliancePolicy,
            readOnlyKnowledge: true,
          });
        }
      }
      return { matches };
    },
  };

  return [searchLogs, searchCode, readFileTool, readConfig, searchDocs];
}
