import { z } from 'zod'
import type { PermissionLevel } from '../../../src/core/events'
import type { PlatformDriver } from '../platform/PlatformDriver'
import type { ContextStore } from '../storage/contextStore'

export interface ToolRuntimeDeps {
  contextStore: ContextStore
  driver: PlatformDriver
  trashItem: (fullPath: string) => Promise<void>
  openPathExternal: (fullPath: string) => Promise<string>
  openExternalUrl: (url: string) => Promise<void>
  getActiveWindowInfo: () => { appName: string; windowTitle: string; profileId: string }
}

export interface ToolResult {
  ok: boolean
  message: string
  data?: Record<string, unknown>
  undo?: () => Promise<void>
}

export interface VerifyResult {
  verified: boolean
  detail: string
}

export interface ToolDefinition<TArgs = Record<string, unknown>> {
  name: string
  description: string
  permissionLevel: PermissionLevel
  inputSchema: z.ZodType<TArgs>
  execute: (args: TArgs, deps: ToolRuntimeDeps) => Promise<ToolResult>
  verify: (args: TArgs, result: ToolResult, deps: ToolRuntimeDeps) => Promise<VerifyResult>
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition<any>>()

  register<TArgs>(tool: ToolDefinition<TArgs>): void {
    this.tools.set(tool.name, tool)
  }

  get(name: string): ToolDefinition<any> | undefined {
    return this.tools.get(name)
  }

  list(): ToolDefinition<any>[] {
    return Array.from(this.tools.values())
  }

  summarizeForPrompt(): string {
    return this.list()
      .map((t) => {
        let paramsText = '{}'
        try {
          const schema = z.toJSONSchema(t.inputSchema) as {
            properties?: Record<string, unknown>
            required?: string[]
          }
          paramsText = JSON.stringify({
            properties: schema.properties ?? {},
            required: schema.required ?? []
          })
        } catch {
          // Keep fallback '{}' if schema cannot serialize
        }
        return `- ${t.name} (L${t.permissionLevel}): ${t.description} | argsSchema=${paramsText}`
      })
      .join('\n')
  }
}
