import type { ToolDefinition } from './types.js';

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  register<TInput extends ToolDefinition['inputSchema'], TOutput extends ToolDefinition['outputSchema']>(
    tool: ToolDefinition<TInput, TOutput>,
  ): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Duplicate tool registration: ${tool.name}`);
    }
    this.tools.set(tool.name, tool as unknown as ToolDefinition);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition[] {
    return [...this.tools.values()];
  }

  listForPrompt(): Array<{ name: string; description: string; riskLevel: string }> {
    return this.list()
      .filter((t) => !t.isWriteAction)
      .map((t) => ({
        name: t.name,
        description: t.description,
        riskLevel: t.riskLevel,
      }));
  }
}
