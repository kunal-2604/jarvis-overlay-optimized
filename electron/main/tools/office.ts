import { z } from 'zod'
import type { ToolDefinition } from './types'

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const OFFICE_ACTION_ENUM = z.enum([
  'new_blank',
  'save',
  'save_as',
  'print',
  'close_document',
  'find',
  'find_and_replace',
  'select_all',
  'undo',
  'redo',
  'bold',
  'italic',
  'underline',
  'heading_1',
  'heading_2',
  'normal_style',
  'bullet_list',
  'numbered_list',
  'align_left',
  'align_center',
  'align_right',
  'justify',
  'page_break',
  'line_spacing_single',
  'line_spacing_1_5',
  'line_spacing_double',
  'insert_table',
  'font_increase',
  'font_decrease',
  'new_slide',
  'duplicate_slide',
  'next_slide',
  'prev_slide',
  'start_slideshow',
  'start_current_slide',
  'end_slideshow',
  'new_worksheet',
  'next_worksheet',
  'prev_worksheet',
  'autosum',
  'toggle_filter',
  'format_currency',
  'format_percent',
  'insert_chart'
])

export type OfficeActionKind = z.infer<typeof OFFICE_ACTION_ENUM>

const SHORTCUT_MAP: Record<Exclude<OfficeActionKind, 'numbered_list' | 'insert_table'>, string[]> = {
  new_blank: ['Control', 'N'],
  save: ['Control', 'S'],
  save_as: ['F12'],
  print: ['Control', 'P'],
  close_document: ['Control', 'W'],
  find: ['Control', 'F'],
  find_and_replace: ['Control', 'H'],
  select_all: ['Control', 'A'],
  undo: ['Control', 'Z'],
  redo: ['Control', 'Y'],
  bold: ['Control', 'B'],
  italic: ['Control', 'I'],
  underline: ['Control', 'U'],
  heading_1: ['Control', 'Alt', '1'],
  heading_2: ['Control', 'Alt', '2'],
  normal_style: ['Control', 'Shift', 'N'],
  bullet_list: ['Control', 'Shift', 'L'],
  align_left: ['Control', 'L'],
  align_center: ['Control', 'E'],
  align_right: ['Control', 'R'],
  justify: ['Control', 'J'],
  page_break: ['Control', 'Enter'],
  line_spacing_single: ['Control', '1'],
  line_spacing_1_5: ['Control', '5'],
  line_spacing_double: ['Control', '2'],
  font_increase: ['Control', 'Shift', 'Period'],
  font_decrease: ['Control', 'Shift', 'Comma'],
  new_slide: ['Control', 'M'],
  duplicate_slide: ['Control', 'D'],
  next_slide: ['PageDown'],
  prev_slide: ['PageUp'],
  start_slideshow: ['F5'],
  start_current_slide: ['Shift', 'F5'],
  end_slideshow: ['Escape'],
  new_worksheet: ['Shift', 'F11'],
  next_worksheet: ['Control', 'PageDown'],
  prev_worksheet: ['Control', 'PageUp'],
  autosum: ['Alt', 'Equal'],
  toggle_filter: ['Control', 'Shift', 'L'],
  format_currency: ['Control', 'Shift', '4'],
  format_percent: ['Control', 'Shift', '5'],
  insert_chart: ['Alt', 'F1']
}

export const officeActionTool: ToolDefinition<{
  action: OfficeActionKind
  targetApp?: 'word' | 'excel' | 'powerpoint' | 'outlook'
}> = {
  name: 'office_action',
  description:
    'Perform an Office 365 command in Word, Excel, PowerPoint, or Outlook (e.g. new_blank, save, save_as, print, close_document, heading_1, heading_2, bullet_list, numbered_list, align_left/center/right, justify, page_break, insert_table, line_spacing_double, new_slide, duplicate_slide, start_slideshow, new_worksheet, autosum, toggle_filter, format_currency, format_percent, insert_chart).',
  permissionLevel: 3,
  inputSchema: z.object({
    action: OFFICE_ACTION_ENUM,
    targetApp: z.enum(['word', 'excel', 'powerpoint', 'outlook']).optional()
  }),
  async execute(args, deps) {
    if (args.targetApp) {
      const sw = await deps.driver.switchApp(args.targetApp)
      if (!sw.ok) {
        return { ok: false, message: sw.error ?? `Could not focus ${args.targetApp}` }
      }
      await sleep(160)
    }

    if (args.action === 'numbered_list') {
      // Word Ribbon sequence: Alt -> H (Home) -> N (Numbering)
      await deps.driver.pressShortcut(['Alt'])
      await sleep(80)
      await deps.driver.pressShortcut(['H'])
      await sleep(80)
      await deps.driver.pressShortcut(['N'])
      return { ok: true, message: 'Numbered list toggled' }
    }

    if (args.action === 'insert_table') {
      // Word/PowerPoint Ribbon: Alt -> N (Insert) -> T (Table) -> I (Insert Table dialog)
      await deps.driver.pressShortcut(['Alt'])
      await sleep(80)
      await deps.driver.pressShortcut(['N'])
      await sleep(80)
      await deps.driver.pressShortcut(['T'])
      await sleep(100)
      await deps.driver.pressShortcut(['I'])
      return { ok: true, message: 'Insert table opened' }
    }

    const keys = SHORTCUT_MAP[args.action]
    await deps.driver.pressShortcut(keys)
    return {
      ok: true,
      message: `Done: ${args.action.replace(/_/g, ' ')}`,
      data: { action: args.action, keys }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}

export const excelCellTool: ToolDefinition<{
  cellRef: string
  valueOrFormula?: string
  focusExcel?: boolean
}> = {
  name: 'excel_cell',
  description:
    'Jump to any cell or range in Microsoft Excel (e.g. "B5", "A1:D10") and optionally write a value or formula (e.g. "=SUM(B2:B4)").',
  permissionLevel: 3,
  inputSchema: z.object({
    cellRef: z
      .string()
      .min(2)
      .max(24)
      .regex(/^[A-Za-z]{1,3}\d{1,6}(?::[A-Za-z]{1,3}\d{1,6})?$/, 'Use Excel ref like B4 or A1:C5'),
    valueOrFormula: z.string().max(400).optional(),
    focusExcel: z.boolean().optional()
  }),
  async execute(args, deps) {
    if (args.focusExcel !== false) {
      const sw = await deps.driver.switchApp('excel')
      if (!sw.ok) {
        return { ok: false, message: sw.error ?? 'Could not focus Microsoft Excel' }
      }
      await sleep(140)
    }

    // Ctrl+G opens Go To dialog -> type cell reference -> Enter
    await deps.driver.pressShortcut(['Control', 'G'])
    await sleep(140)
    await deps.driver.insertText(args.cellRef.toUpperCase())
    await sleep(60)
    await deps.driver.pressShortcut(['Enter'])

    if (args.valueOrFormula !== undefined) {
      await sleep(120)
      await deps.driver.insertText(args.valueOrFormula)
      await sleep(50)
      await deps.driver.pressShortcut(['Enter'])
      return {
        ok: true,
        message: `Updated cell ${args.cellRef.toUpperCase()}`,
        data: { cellRef: args.cellRef.toUpperCase(), value: args.valueOrFormula }
      }
    }

    return {
      ok: true,
      message: `Selected cell ${args.cellRef.toUpperCase()}`,
      data: { cellRef: args.cellRef.toUpperCase() }
    }
  },
  async verify(_args, result) {
    return { verified: result.ok, detail: result.message }
  }
}
