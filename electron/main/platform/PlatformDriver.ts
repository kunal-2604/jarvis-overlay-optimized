export interface PlatformDriver {
  moveMouse(x: number, y: number): Promise<void>
  click(button: 'left' | 'right' | 'double'): Promise<void>
  mouseDown(button: 'left' | 'right'): Promise<void>
  mouseUp(button: 'left' | 'right'): Promise<void>
  scroll(dx: number, dy: number): Promise<void>
  pressShortcut(keys: string[]): Promise<void>
  insertText(text: string): Promise<void>
  switchApp(appName: string): Promise<{ ok: boolean; error?: string }>
  closeApp(appName: string): Promise<{ ok: boolean; error?: string }>
}
