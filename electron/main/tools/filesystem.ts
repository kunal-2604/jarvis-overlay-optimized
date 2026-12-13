import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmdirSync,
  statSync
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { validateSafePath } from '../execution/pathGuard'
import type { ToolDefinition } from './types'

const MAX_SEARCH_RESULTS = 25

function walkSearch(
  dir: string,
  queryLower: string,
  results: string[],
  depth = 0
): void {
  if (depth > 5 || results.length >= MAX_SEARCH_RESULTS) return
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (results.length >= MAX_SEARCH_RESULTS) break
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name.startsWith('.')) {
      continue
    }
    const full = join(dir, entry.name)
    if (entry.name.toLowerCase().includes(queryLower)) {
      results.push(full)
    }
    if (entry.isDirectory()) {
      walkSearch(full, queryLower, results, depth + 1)
    }
  }
}

export const searchFilesTool: ToolDefinition<{ query: string; rootDir?: string }> = {
  name: 'search_files',
  description: 'Search files and folders by name inside authorized directories.',
  permissionLevel: 1,
  inputSchema: z.object({
    query: z.string().min(1).max(120),
    rootDir: z.string().optional()
  }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const rootsToSearch: string[] = []

    if (args.rootDir) {
      const check = validateSafePath(args.rootDir, allowedRoots)
      if (!check.allowed) return { ok: false, message: check.reason ?? 'Disallowed rootDir' }
      rootsToSearch.push(check.resolvedPath)
    } else {
      rootsToSearch.push(...allowedRoots)
    }

    const matches: string[] = []
    const q = args.query.toLowerCase()
    for (const root of rootsToSearch) {
      if (existsSync(root)) walkSearch(root, q, matches)
    }

    if (matches.length > 0) {
      const first = matches[0]
      const isDir = existsSync(first) && statSync(first).isDirectory()
      if (isDir) {
        deps.contextStore.updateWorkingContext({ currentProjectDir: first })
      } else {
        deps.contextStore.recordRecentFile(first)
      }
    }

    return {
      ok: true,
      message:
        matches.length > 0
          ? `Found ${matches.length} match(es) for "${args.query}".`
          : `No files or folders matched "${args.query}".`,
      data: { matches }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const listDirectoryTool: ToolDefinition<{ path: string }> = {
  name: 'list_directory',
  description: 'List files and subfolders in an authorized directory.',
  permissionLevel: 1,
  inputSchema: z.object({ path: z.string().min(1) }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }
    if (!existsSync(check.resolvedPath) || !statSync(check.resolvedPath).isDirectory()) {
      return { ok: false, message: `Directory not found: ${check.resolvedPath}` }
    }

    const items = readdirSync(check.resolvedPath, { withFileTypes: true })
      .slice(0, 60)
      .map((d) => ({ name: d.name, type: d.isDirectory() ? 'folder' : 'file' }))

    deps.contextStore.updateWorkingContext({ currentProjectDir: check.resolvedPath })
    return {
      ok: true,
      message: `Listed ${items.length} item(s) in ${basename(check.resolvedPath)}.`,
      data: { path: check.resolvedPath, items }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const createFolderTool: ToolDefinition<{ path: string }> = {
  name: 'create_folder',
  description: 'Create a new folder inside an authorized directory.',
  permissionLevel: 2,
  inputSchema: z.object({ path: z.string().min(1) }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }

    const existedBefore = existsSync(check.resolvedPath)
    mkdirSync(check.resolvedPath, { recursive: true })
    deps.contextStore.updateWorkingContext({
      lastCreatedFolder: check.resolvedPath,
      currentProjectDir: check.resolvedPath
    })

    return {
      ok: true,
      message: existedBefore
        ? `Folder already exists: ${check.resolvedPath}`
        : `Created folder "${basename(check.resolvedPath)}".`,
      data: { path: check.resolvedPath },
      undo: existedBefore
        ? undefined
        : async () => {
            if (existsSync(check.resolvedPath)) rmdirSync(check.resolvedPath)
          }
    }
  },
  async verify(args, result, deps) {
    if (!result.ok) return { verified: false, detail: result.message }
    const target = String(result.data?.path ?? args.path)
    const ok = existsSync(target) && statSync(target).isDirectory()
    return {
      verified: ok,
      detail: ok ? `Verified folder exists at ${target}` : `Folder missing after create: ${target}`
    }
  }
}

export const openFileTool: ToolDefinition<{ path: string }> = {
  name: 'open_file',
  description: 'Open an authorized file or folder using the default OS application.',
  permissionLevel: 2,
  inputSchema: z.object({ path: z.string().min(1) }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }
    if (!existsSync(check.resolvedPath)) {
      return { ok: false, message: `File not found: ${check.resolvedPath}` }
    }

    const err = await deps.openPathExternal(check.resolvedPath)
    if (err) {
      return { ok: false, message: `Failed to open ${check.resolvedPath}: ${err}` }
    }

    deps.contextStore.updateWorkingContext({ openedDocument: check.resolvedPath })
    deps.contextStore.recordRecentFile(check.resolvedPath)

    return {
      ok: true,
      message: `Opened "${basename(check.resolvedPath)}".`,
      data: { path: check.resolvedPath }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const moveFileTool: ToolDefinition<{ sourcePath: string; destinationPath: string }> = {
  name: 'move_file',
  description: 'Move a file or folder within authorized directories.',
  permissionLevel: 3,
  inputSchema: z.object({
    sourcePath: z.string().min(1),
    destinationPath: z.string().min(1)
  }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const srcCheck = validateSafePath(args.sourcePath, allowedRoots)
    const dstCheck = validateSafePath(args.destinationPath, allowedRoots)
    if (!srcCheck.allowed) return { ok: false, message: srcCheck.reason ?? 'Source blocked' }
    if (!dstCheck.allowed) return { ok: false, message: dstCheck.reason ?? 'Destination blocked' }

    if (!existsSync(srcCheck.resolvedPath)) {
      return { ok: false, message: `Source not found: ${srcCheck.resolvedPath}` }
    }

    const finalDest =
      existsSync(dstCheck.resolvedPath) && statSync(dstCheck.resolvedPath).isDirectory()
        ? join(dstCheck.resolvedPath, basename(srcCheck.resolvedPath))
        : dstCheck.resolvedPath

    mkdirSync(dirname(finalDest), { recursive: true })
    renameSync(srcCheck.resolvedPath, finalDest)
    deps.contextStore.recordRecentFile(finalDest)

    return {
      ok: true,
      message: `Moved "${basename(srcCheck.resolvedPath)}" to ${finalDest}.`,
      data: { sourcePath: srcCheck.resolvedPath, destinationPath: finalDest },
      undo: async () => {
        if (existsSync(finalDest)) {
          renameSync(finalDest, srcCheck.resolvedPath)
        }
      }
    }
  },
  async verify(_args, result) {
    if (!result.ok) return { verified: false, detail: result.message }
    const dst = String(result.data?.destinationPath ?? '')
    const src = String(result.data?.sourcePath ?? '')
    const ok = existsSync(dst) && !existsSync(src)
    return {
      verified: ok,
      detail: ok ? `Verified moved to ${dst}` : `Move verification failed for ${dst}`
    }
  }
}

export const copyFileTool: ToolDefinition<{ sourcePath: string; destinationPath: string }> = {
  name: 'copy_file',
  description: 'Copy a file within authorized directories.',
  permissionLevel: 2,
  inputSchema: z.object({
    sourcePath: z.string().min(1),
    destinationPath: z.string().min(1)
  }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const srcCheck = validateSafePath(args.sourcePath, allowedRoots)
    const dstCheck = validateSafePath(args.destinationPath, allowedRoots)
    if (!srcCheck.allowed) return { ok: false, message: srcCheck.reason ?? 'Source blocked' }
    if (!dstCheck.allowed) return { ok: false, message: dstCheck.reason ?? 'Destination blocked' }

    if (!existsSync(srcCheck.resolvedPath) || statSync(srcCheck.resolvedPath).isDirectory()) {
      return { ok: false, message: `Source file not found: ${srcCheck.resolvedPath}` }
    }

    const finalDest =
      existsSync(dstCheck.resolvedPath) && statSync(dstCheck.resolvedPath).isDirectory()
        ? join(dstCheck.resolvedPath, basename(srcCheck.resolvedPath))
        : dstCheck.resolvedPath

    mkdirSync(dirname(finalDest), { recursive: true })
    copyFileSync(srcCheck.resolvedPath, finalDest)
    deps.contextStore.recordRecentFile(finalDest)

    return {
      ok: true,
      message: `Copied "${basename(srcCheck.resolvedPath)}" to ${finalDest}.`,
      data: { destinationPath: finalDest }
    }
  },
  async verify(_args, result) {
    if (!result.ok) return { verified: false, detail: result.message }
    const dst = String(result.data?.destinationPath ?? '')
    const ok = existsSync(dst)
    return { verified: ok, detail: ok ? `Verified copy exists at ${dst}` : `Copy missing: ${dst}` }
  }
}

export const renameFileTool: ToolDefinition<{ path: string; newName: string }> = {
  name: 'rename_file',
  description: 'Rename a file or folder in its current directory.',
  permissionLevel: 3,
  inputSchema: z.object({
    path: z.string().min(1),
    newName: z.string().min(1).max(120)
  }),
  async execute(args, deps) {
    if (args.newName.includes('/') || args.newName.includes('\\')) {
      return { ok: false, message: 'newName cannot contain path separators' }
    }
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }
    if (!existsSync(check.resolvedPath)) {
      return { ok: false, message: `Target not found: ${check.resolvedPath}` }
    }

    const renamed = join(dirname(check.resolvedPath), args.newName.trim())
    const dstCheck = validateSafePath(renamed, allowedRoots)
    if (!dstCheck.allowed) return { ok: false, message: dstCheck.reason ?? 'Destination blocked' }

    renameSync(check.resolvedPath, dstCheck.resolvedPath)
    deps.contextStore.recordRecentFile(dstCheck.resolvedPath)

    return {
      ok: true,
      message: `Renamed "${basename(check.resolvedPath)}" to "${args.newName}".`,
      data: { oldPath: check.resolvedPath, newPath: dstCheck.resolvedPath },
      undo: async () => {
        if (existsSync(dstCheck.resolvedPath)) {
          renameSync(dstCheck.resolvedPath, check.resolvedPath)
        }
      }
    }
  },
  async verify(_args, result) {
    if (!result.ok) return { verified: false, detail: result.message }
    const nextPath = String(result.data?.newPath ?? '')
    const ok = existsSync(nextPath)
    return {
      verified: ok,
      detail: ok ? `Verified renamed item at ${nextPath}` : `Renamed item missing: ${nextPath}`
    }
  }
}

export const deleteFileTool: ToolDefinition<{ path: string }> = {
  name: 'delete_file',
  description: 'Move an authorized file or folder to the OS Recycle Bin (Level 4 confirmation required).',
  permissionLevel: 4,
  inputSchema: z.object({ path: z.string().min(1) }),
  async execute(args, deps) {
    const allowedRoots = deps.contextStore.getSnapshot().preferences.allowedRoots
    const check = validateSafePath(args.path, allowedRoots)
    if (!check.allowed) return { ok: false, message: check.reason ?? 'Path blocked' }
    if (!existsSync(check.resolvedPath)) {
      return { ok: false, message: `Target not found: ${check.resolvedPath}` }
    }

    await deps.trashItem(check.resolvedPath)
    return {
      ok: true,
      message: `Moved "${basename(check.resolvedPath)}" to Recycle Bin.`,
      data: { trashedPath: check.resolvedPath }
    }
  },
  async verify(_args, result) {
    if (!result.ok) return { verified: false, detail: result.message }
    const trashed = String(result.data?.trashedPath ?? '')
    const ok = !existsSync(trashed)
    return {
      verified: ok,
      detail: ok
        ? `Verified "${basename(trashed)}" was moved to Recycle Bin`
        : `Item still present after trash: ${trashed}`
    }
  }
}
