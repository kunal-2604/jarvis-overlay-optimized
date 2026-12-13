import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlanExecutor } from '../electron/main/execution/executor'
import { validateSafeHttpUrl, validateSafePath } from '../electron/main/execution/pathGuard'
import type { PlatformDriver } from '../electron/main/platform/PlatformDriver'
import { ContextStore } from '../electron/main/storage/contextStore'
import { createDefaultToolRegistry } from '../electron/main/tools/registry'
import type { ToolRuntimeDeps } from '../electron/main/tools/types'
import { AssistantEventBus } from '../src/core/events'

const tempDirs: string[] = []
const openStores: ContextStore[] = []

afterEach(() => {
  while (openStores.length > 0) {
    try {
      openStores.pop()!.close()
    } catch {}
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function makeTestHarness() {
  const root = mkdtempSync(join(tmpdir(), 'jarvis-tools-'))
  tempDirs.push(root)

  const contextStore = new ContextStore(join(root, 'ctx.db'), [root])
  openStores.push(contextStore)
  const eventBus = new AssistantEventBus('test_session')
  const registry = createDefaultToolRegistry()

  const driver: PlatformDriver = {
    moveMouse: vi.fn().mockResolvedValue(undefined),
    click: vi.fn().mockResolvedValue(undefined),
    mouseDown: vi.fn().mockResolvedValue(undefined),
    mouseUp: vi.fn().mockResolvedValue(undefined),
    scroll: vi.fn().mockResolvedValue(undefined),
    pressShortcut: vi.fn().mockResolvedValue(undefined),
    insertText: vi.fn().mockResolvedValue(undefined),
    switchApp: vi.fn().mockResolvedValue({ ok: true }),
    closeApp: vi.fn().mockResolvedValue({ ok: true })
  }

  const trashed: string[] = []
  const deps: ToolRuntimeDeps = {
    contextStore,
    driver,
    trashItem: async (p) => {
      trashed.push(p)
      rmSync(p, { recursive: true, force: true })
    },
    openPathExternal: async () => '',
    openExternalUrl: vi.fn().mockResolvedValue(undefined),
    getActiveWindowInfo: () => ({
      appName: 'WINWORD.EXE',
      windowTitle: 'Notes.docx - Word',
      profileId: 'word'
    })
  }

  const executor = new PlanExecutor(registry, deps, eventBus)
  return { root, contextStore, eventBus, executor, deps, trashed }
}

describe('pathGuard security', () => {
  it('blocks directory traversal and unauthorized paths, and validates HTTP/HTTPS URLs only', () => {
    const allowed = ['C:\\Users\\demo\\Documents']
    expect(validateSafePath('..\\..\\Windows\\System32\\cmd.exe', allowed).allowed).toBe(false)
    expect(validateSafePath('C:\\Windows\\notepad.exe', allowed).allowed).toBe(false)
    expect(validateSafePath('AI Models', allowed).allowed).toBe(true)

    expect(validateSafeHttpUrl('https://docs.google.com').valid).toBe(true)
    expect(validateSafeHttpUrl('javascript:alert(1)').valid).toBe(false)
    expect(validateSafeHttpUrl('file:///C:/secret.txt').valid).toBe(false)
  })
})

describe('PlanExecutor + ToolRegistry + Verifier', () => {
  it('creates, reads, searches, renames, and undoes document/folder actions with verification', async () => {
    const { root, contextStore, executor } = makeTestHarness()

    // Level 2: create_folder
    const folderPath = join(root, 'KrishiAI')
    const r1 = await executor.executeSingleTool('create_folder', { path: folderPath })
    expect(r1.status).toBe('completed')
    expect(existsSync(folderPath)).toBe(true)
    expect(contextStore.getSnapshot().working.lastCreatedFolder).toBe(folderPath)

    // Level 2: create_document
    const docPath = join(folderPath, 'summary.md')
    const r2 = await executor.executeSingleTool('create_document', {
      path: docPath,
      content: '# KrishiAI Summary\n'
    })
    expect(r2.status).toBe('completed')
    expect(readFileSync(docPath, 'utf8')).toContain('KrishiAI Summary')

    // Level 1: search_files & read_document
    const r3 = await executor.executeSingleTool('search_files', { query: 'summary' })
    expect(r3.status).toBe('completed')
    const r4 = await executor.executeSingleTool('read_document', { path: docPath })
    expect(r4.status).toBe('completed')

    // Level 3: rename_file + Undo reverses rename!
    const r5 = await executor.executeSingleTool('rename_file', {
      path: docPath,
      newName: 'final_summary.md'
    })
    expect(r5.status).toBe('completed')
    const renamedPath = join(folderPath, 'final_summary.md')
    expect(existsSync(renamedPath)).toBe(true)
    expect(existsSync(docPath)).toBe(false)

    const undoRes = await executor.undoLast()
    expect(undoRes.ok).toBe(true)
    expect(existsSync(docPath)).toBe(true)
    expect(existsSync(renamedPath)).toBe(false)

    contextStore.close()
  })

  it('requires explicit confirmation for Level 4 delete_file and respects approval/cancellation', async () => {
    const { root, contextStore, eventBus, executor, trashed } = makeTestHarness()

    const docPath = join(root, 'temp.txt')
    await executor.executeSingleTool('create_document', { path: docPath, content: 'hello' })

    const confirmEvents: string[] = []
    eventBus.subscribe((e) => {
      if (e.event === 'action.requires_confirmation') confirmEvents.push(e.data.planId)
    })

    // First attempt pauses at Level 4 gate
    const pending = await executor.executeSingleTool('delete_file', { path: docPath })
    expect(pending.status).toBe('awaiting_confirmation')
    expect(confirmEvents).toContain(pending.planId)
    expect(existsSync(docPath)).toBe(true)

    // Cancelling leaves the file untouched
    const cancelRes = await executor.resolveConfirmation(pending.planId, false)
    expect(cancelRes?.status).toBe('cancelled')
    expect(existsSync(docPath)).toBe(true)

    // Second attempt + approval moves file to trash and verifies removal
    const pending2 = await executor.executeSingleTool('delete_file', { path: docPath })
    const approved = await executor.resolveConfirmation(pending2.planId, true)
    expect(approved?.status).toBe('completed')
    expect(trashed).toContain(docPath)
    expect(existsSync(docPath)).toBe(false)

    contextStore.close()
  })

  it('supports close_application, office_action, and excel_cell tools', async () => {
    const { executor, deps, contextStore } = makeTestHarness()

    const closeRes = await executor.executeSingleTool('close_application', { appName: 'Word' })
    expect(closeRes.status).toBe('completed')
    expect(deps.driver.closeApp).toHaveBeenCalledWith('Word')

    const officeRes = await executor.executeSingleTool('office_action', {
      action: 'heading_1',
      targetApp: 'word'
    })
    expect(officeRes.status).toBe('completed')
    expect(deps.driver.pressShortcut).toHaveBeenCalledWith(['Control', 'Alt', '1'])

    const cellRes = await executor.executeSingleTool('excel_cell', {
      cellRef: 'b4',
      valueOrFormula: '=SUM(B2:B3)'
    })
    expect(cellRes.status).toBe('completed')
    expect(deps.driver.insertText).toHaveBeenCalledWith('B4')
    expect(deps.driver.insertText).toHaveBeenCalledWith('=SUM(B2:B3)')

    contextStore.close()
  })
})
