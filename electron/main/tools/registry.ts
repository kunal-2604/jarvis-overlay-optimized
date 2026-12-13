import {
  closeApplicationTool,
  getActiveWindowTool,
  keyboardShortcutTool,
  openApplicationTool,
  openUrlTool
} from './desktop'
import { createDocumentTool, editDocumentTool, readDocumentTool } from './documents'
import {
  copyFileTool,
  createFolderTool,
  deleteFileTool,
  listDirectoryTool,
  moveFileTool,
  openFileTool,
  renameFileTool,
  searchFilesTool
} from './filesystem'
import { excelCellTool, officeActionTool } from './office'
import { ToolRegistry } from './types'

export function createDefaultToolRegistry(): ToolRegistry {
  const registry = new ToolRegistry()

  // Level 1: Read-only
  registry.register(searchFilesTool)
  registry.register(listDirectoryTool)
  registry.register(readDocumentTool)
  registry.register(getActiveWindowTool)

  // Level 2: Low-risk
  registry.register(createFolderTool)
  registry.register(createDocumentTool)
  registry.register(openFileTool)
  registry.register(copyFileTool)
  registry.register(openApplicationTool)
  registry.register(openUrlTool)

  // Level 3: Modifying
  registry.register(editDocumentTool)
  registry.register(moveFileTool)
  registry.register(renameFileTool)
  registry.register(keyboardShortcutTool)
  registry.register(closeApplicationTool)
  registry.register(officeActionTool)
  registry.register(excelCellTool)

  // Level 4: High-impact (requires explicit user confirmation)
  registry.register(deleteFileTool)

  return registry
}
