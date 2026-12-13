import { GoogleGenAI } from '@google/genai'
import { TokenBucketLimiter } from './geminiClient'

export interface LlmJsonRequest {
  systemInstruction: string
  userPrompt: string
  jsonSchema?: unknown
  preferSmart?: boolean
  maxOutputTokens?: number
}

export type LlmJsonResponse =
  | { ok: true; json: unknown; model: string }
  | { ok: false; rateLimited?: boolean; error: string }

export interface LlmProvider {
  readonly name: string
  generateJson(req: LlmJsonRequest): Promise<LlmJsonResponse>
}

const DEFAULT_FAST = 'gemini-3.1-flash-lite'
const DEFAULT_SMART = 'gemini-3.5-flash'
const FALLBACK_MODEL = 'gemini-3.5-flash-lite'
const DEPRECATED = new Set(['gemini-2.5-flash-lite', 'gemini-2.5-flash'])

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  let payload = fenced ? fenced[1].trim() : trimmed

  // If surrounding prose exists, slice out the outer JSON object or array
  if (!payload.startsWith('{') && !payload.startsWith('[')) {
    const firstObj = payload.indexOf('{')
    const lastObj = payload.lastIndexOf('}')
    if (firstObj >= 0 && lastObj > firstObj) {
      payload = payload.slice(firstObj, lastObj + 1)
    }
  }

  const parsed = JSON.parse(payload)
  if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
    return parsed[0]
  }
  return parsed
}

function pickModel(envVal: string | undefined, fallback: string): string {
  const t = envVal?.trim()
  return !t || DEPRECATED.has(t) ? fallback : t
}

export class GeminiLlmProvider implements LlmProvider {
  readonly name = 'gemini'
  private readonly limiter: TokenBucketLimiter

  constructor(limiter?: TokenBucketLimiter) {
    this.limiter = limiter ?? new TokenBucketLimiter(10, 10)
  }

  async generateJson(req: LlmJsonRequest): Promise<LlmJsonResponse> {
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return { ok: false, error: 'GEMINI_API_KEY is not configured in .env' }
    }

    const budget = this.limiter.tryConsume()
    if (!budget.allowed) {
      return {
        ok: false,
        rateLimited: true,
        error: `Busy for a moment - try again in ${Math.ceil(budget.retryAfterMs / 1000)}s`
      }
    }

    const primary = req.preferSmart
      ? pickModel(process.env.GEMINI_SMART_MODEL, DEFAULT_SMART)
      : pickModel(process.env.GEMINI_FAST_MODEL, DEFAULT_FAST)
    const candidates = primary === FALLBACK_MODEL ? [primary] : [primary, FALLBACK_MODEL]

    const ai = new GoogleGenAI({ apiKey })
    let lastError = 'Gemini request failed'

    for (const model of candidates) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: req.userPrompt,
          config: {
            systemInstruction: req.systemInstruction,
            temperature: 0.1,
            maxOutputTokens: req.maxOutputTokens ?? 1024,
            responseMimeType: 'application/json',
            ...(req.jsonSchema ? { responseJsonSchema: req.jsonSchema } : {})
          }
        })
        const raw = res.text?.trim()
        if (!raw) continue
        return { ok: true, json: extractJsonObject(raw), model }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err)
        const isAuthFailure =
          lastError.includes('401') ||
          lastError.includes('403') ||
          lastError.includes('API_KEY_INVALID')
        if (isAuthFailure) break
      }
    }

    return { ok: false, error: lastError }
  }
}

export class OllamaLlmProvider implements LlmProvider {
  readonly name = 'ollama'

  constructor(
    private readonly getModel: () => string,
    private readonly baseUrl = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'
  ) {}

  async generateJson(req: LlmJsonRequest): Promise<LlmJsonResponse> {
    const model = this.getModel() || 'qwen2.5:3b'
    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          options: { temperature: 0.1 },
          messages: [
            { role: 'system', content: req.systemInstruction },
            { role: 'user', content: req.userPrompt }
          ]
        })
      })
      if (!response.ok) {
        return { ok: false, error: `Ollama HTTP ${response.status}` }
      }
      const data = (await response.json()) as { message?: { content?: string } }
      const raw = data.message?.content?.trim()
      if (!raw) return { ok: false, error: 'Empty response from Ollama' }
      return { ok: true, json: extractJsonObject(raw), model: `ollama:${model}` }
    } catch (err) {
      return {
        ok: false,
        error: `Ollama unavailable (${err instanceof Error ? err.message : String(err)})`
      }
    }
  }
}
