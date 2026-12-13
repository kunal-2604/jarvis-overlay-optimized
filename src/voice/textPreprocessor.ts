import type { AssistAction } from '../core/types'

const QUESTION_STARTERS =
  /^(who|what|where|when|why|how|is|are|was|were|can|could|would|will|should|do|does|did|have|has|had|may|might)\b/i

const NEXT_PARAGRAPH_PHRASES =
  /\b(?:let'?s\s+start\s+(?:on\s+)?(?:a\s+|the\s+)?new\s+paragraph|start\s+(?:a\s+)?new\s+paragraph|move\s+to\s+(?:the\s+)?new\s+paragraph|new\s+paragraph|next\s+paragraph)\b/gi

const NEXT_LINE_PHRASES =
  /\b(?:let'?s\s+start\s+(?:on\s+)?(?:the\s+)?next\s+line|let'?s\s+go\s+to\s+(?:the\s+)?next\s+line|start\s+(?:on\s+)?(?:the\s+)?next\s+line|go\s+to\s+(?:the\s+)?next\s+line|move\s+to\s+(?:the\s+)?next\s+line|next\s+line|new\s+line)\b/gi

const SPOKEN_PUNCTUATION: Array<[RegExp, string]> = [
  [/\b(?:full\s*stop|period)\b/gi, '.'],
  [/\b(?:exclamation\s*(?:mark|point))\b/gi, '!'],
  [/\b(?:question\s*mark)\b/gi, '?'],
  [/\bsemicolon\b/gi, ';'],
  [/\bcolon\b/gi, ':'],
  [/\bcomma\b/gi, ','],
  [/\b(?:hyphen|dash)\b/gi, '-']
]

function applySpokenPunctuation(text: string): string {
  let out = text
  for (const [pattern, symbol] of SPOKEN_PUNCTUATION) {
    out = out.replace(pattern, symbol)
  }
  // Remove spaces before punctuation: "hello , world ." -> "hello, world."
  out = out.replace(/\s+([.,!?;:])/g, '$1')
  // Collapse multiple spaces
  out = out.replace(/[ \t]{2,}/g, ' ').trim()
  return out
}

function capitalizeSentences(text: string, capitalizeFirst: boolean): string {
  // Capitalize standalone "i" and common contractions
  let out = text.replace(/\bi\b/g, 'I').replace(/\bi'([a-z]+)/g, "I'$1")

  if (capitalizeFirst) {
    out = out.replace(/^([a-z])/, (_, c: string) => c.toUpperCase())
  }

  // Capitalize letter immediately following sentence-ending punctuation
  out = out.replace(/([.!?]\s+)([a-z])/g, (_, prefix: string, c: string) => `${prefix}${c.toUpperCase()}`)
  return out
}

function ensureTerminalPunctuation(segment: string): string {
  const trimmed = segment.trim()
  if (!trimmed) return ''

  // Already ends with punctuation or quote/bracket
  if (/[.!?,;:\-"')\]….]$/.test(trimmed)) {
    return trimmed
  }

  const wordCount = trimmed.split(/\s+/).filter(Boolean).length
  if (wordCount <= 1) {
    return trimmed
  }

  // Detect natural questions vs statements
  if (wordCount >= 3 && QUESTION_STARTERS.test(trimmed)) {
    return `${trimmed}?`
  }

  return `${trimmed}.`
}

export class DictationPreprocessor {
  private needsSpaceBeforeNext = false
  private atSentenceStart = true

  reset(): void {
    this.needsSpaceBeforeNext = false
    this.atSentenceStart = true
  }

  /**
   * Converts a raw dictated transcript into smart, punctuated AssistActions
   * with automatic inter-sentence spacing, capitalization, spoken punctuation,
   * and embedded/standalone "next line" / "new paragraph" breaks.
   */
  process(rawTranscript: string): AssistAction[] {
    const trimmed = rawTranscript.trim()
    if (!trimmed) return []

    // Normalize spoken line/paragraph breaks into control tokens
    const tokenized = trimmed
      .replace(NEXT_PARAGRAPH_PHRASES, ' \n\n ')
      .replace(NEXT_LINE_PHRASES, ' \n ')

    const parts = tokenized.split(/(\n\n|\n)/)
    const actions: AssistAction[] = []

    for (const part of parts) {
      if (part === '\n\n') {
        actions.push({ type: 'SHORTCUT', keys: ['Enter'] })
        actions.push({ type: 'SHORTCUT', keys: ['Enter'] })
        this.needsSpaceBeforeNext = false
        this.atSentenceStart = true
        continue
      }

      if (part === '\n') {
        actions.push({ type: 'SHORTCUT', keys: ['Enter'] })
        this.needsSpaceBeforeNext = false
        this.atSentenceStart = true
        continue
      }

      const cleaned = part.trim()
      if (!cleaned) continue

      let formatted = applySpokenPunctuation(cleaned)
      if (!formatted) continue

      const isStandalonePunctuation = /^[.,!?;:\-]+$/.test(formatted)
      if (isStandalonePunctuation) {
        actions.push({ type: 'INSERT_TEXT', text: formatted })
        this.needsSpaceBeforeNext = true
        this.atSentenceStart = /[.!?]/.test(formatted)
        continue
      }

      formatted = ensureTerminalPunctuation(formatted)
      formatted = capitalizeSentences(formatted, this.atSentenceStart)

      const textToInsert = this.needsSpaceBeforeNext ? ` ${formatted}` : formatted
      actions.push({ type: 'INSERT_TEXT', text: textToInsert })

      this.needsSpaceBeforeNext = true
      this.atSentenceStart = /[.!?]["')\]]*$/.test(formatted)
    }

    return actions
  }
}
