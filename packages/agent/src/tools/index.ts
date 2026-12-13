import { createFilesystemTools } from './filesystem-tools.js';
import { createNetworkAndDbTools, type NetworkDbToolConfig } from './network-db-tools.js';
import { ToolRegistry } from './registry.js';
import { createGuardedWriteTools } from './write-guard-tools.js';

export * from './types.js';
export * from './registry.js';
export * from './sandbox-fs.js';
export * from './filesystem-tools.js';
export * from './network-db-tools.js';
export * from './write-guard-tools.js';

export interface CreateDefaultToolRegistryConfig extends NetworkDbToolConfig {
  sandboxRootPath: string;
}

export function createDefaultToolRegistry(config: CreateDefaultToolRegistryConfig): ToolRegistry {
  const registry = new ToolRegistry();

  for (const tool of createFilesystemTools(config.sandboxRootPath)) {
    registry.register(tool);
  }
  for (const tool of createNetworkAndDbTools(config)) {
    registry.register(tool);
  }
  for (const tool of createGuardedWriteTools()) {
    registry.register(tool);
  }

  return registry;
}
