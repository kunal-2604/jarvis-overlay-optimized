import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { z } from 'zod'
import { validateSafePath } from '../execution/pathGuard'
import type { ToolDefinition } from './types'

const MAX_READ_BYTES = 64 * 1024

export const readDocumentTool: ToolDefinition<{ path: string }> = {
  name: 'read_document',
  description: 'Read text content of a file inside authorized directories.',
  permissionLevel: 1,
  inputSchema: z.object({ path: z.string().min(1) }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }
    if (!existsSync(check.resolvedPath) || statSync(check.resolvedPath).isDirectory()) {
      return { ok: false, message: `Document not found: ${check.resolvedPath}` }
    }

    const raw = readFileSync(check.resolvedPath)
    const slice = raw.subarray(0, MAX_READ_BYTES)
    const content = slice.toString('utf8')

    deps.contextStore.updateWorkingContext({ openedDocument: check.resolvedPath })
    deps.contextStore.recordRecentFile(check.resolvedPath)

    return {
      ok: true,
      message: `Read "${basename(check.resolvedPath)}" (${content.length} chars).`,
      data: {
        path: check.resolvedPath,
        content,
        truncated: raw.length > MAX_READ_BYTES
      }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const createDocumentTool: ToolDefinition<{ path: string; content: string }> = {
  name: 'create_document',
  description:
    'Create a new document inside an authorized directory (.md, .txt, .rtf for Word, or .csv for Excel spreadsheets).',
  permissionLevel: 2,
  inputSchema: z.object({
    path: z.string().min(1),
    content: z.string()
  }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }

    const priorContent = existsSync(check.resolvedPath)
      ? readFileSync(check.resolvedPath, 'utf8')
      : null

    mkdirSync(dirname(check.resolvedPath), { recursive: true })
    writeFileSync(check.resolvedPath, args.content, 'utf8')

    deps.contextStore.updateWorkingContext({
      lastCreatedFile: check.resolvedPath,
      openedDocument: check.resolvedPath
    })
    deps.contextStore.recordRecentFile(check.resolvedPath)

    return {
      ok: true,
      message: `Created document "${basename(check.resolvedPath)}".`,
      data: { path: check.resolvedPath, bytes: Buffer.byteLength(args.content, 'utf8') },
      undo: async () => {
        if (priorContent !== null) {
          writeFileSync(check.resolvedPath, priorContent, 'utf8')
        } else if (existsSync(check.resolvedPath)) {
          await deps.trashItem(check.resolvedPath)
        }
      }
    }
  },
  async verify(_args, result) {
    if (!result.ok) return { verified: false, detail: result.message }
    const filePath = String(result.data?.path ?? '')
    const ok = existsSync(filePath) && statSync(filePath).isFile()
    return {
      verified: ok,
      detail: ok ? `Verified document saved at ${filePath}` : `Document missing at ${filePath}`
    }
  }
}

export const editDocumentTool: ToolDefinition<{
  path: string
  mode: 'append' | 'replace'
  content: string
}> = {
  name: 'edit_document',
  description: 'Append to or replace content of an existing document in an authorized directory.',
  permissionLevel: 3,
  inputSchema: z.object({
    path: z.string().min(1),
    mode: z.enum(['append', 'replace']).default('append'),
    content: z.string()
  }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }
    if (!existsSync(check.resolvedPath)) {
      return { ok: false, message: `Document not found: ${check.resolvedPath}` }
    }

    const previous = readFileSync(check.resolvedPath, 'utf8')
    const nextContent =
      args.mode === 'append'
        ? `${previous}${previous.endsWith('\n') || previous === '' ? '' : '\n'}${args.content}`
        : args.content

    writeFileSync(check.resolvedPath, nextContent, 'utf8')
    deps.contextStore.updateWorkingContext({ openedDocument: check.resolvedPath })

    return {
      ok: true,
      message: `Updated "${basename(check.resolvedPath)}" (${args.mode}).`,
      data: { path: check.resolvedPath, length: nextContent.length },
      undo: async () => {
        writeFileSync(check.resolvedPath, previous, 'utf8')
      }
    }
  },
  async verify(_args, result) {
    if (!result.ok) return { verified: false, detail: result.message }
    const filePath = String(result.data?.path ?? '')
    const ok = existsSync(filePath)
    return {
      verified: ok,
      detail: ok ? `Verified updated document at ${filePath}` : `Document missing: ${filePath}`
    }
  }
}
