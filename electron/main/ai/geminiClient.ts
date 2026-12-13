import { GoogleGenAI } from '@google/genai'
import { getAppProfile } from '../../../profiles/registry'
import type { Mode, ProfileId } from '../../../src/core/types'
import { ACTION_PLAN_JSON_SCHEMA, ActionPlanSchema, type ActionPlan } from './actionSchema'
import { buildGeminiSystemInstruction } from './promptBuilder'

export interface GeminiQueryRequest {
  transcript: string
  profileId: ProfileId
  mode: Mode
}

export type GeminiQueryResult =
  | {
      ok: true
      plan: ActionPlan
      model: string
      cached: boolean
    }
  | {
      ok: false
      rateLimited?: boolean
      retryAfterMs?: number
      error: string
    }

const DEFAULT_FAST_MODEL = 'gemini-3.1-flash-lite'
const DEFAULT_SMART_MODEL = 'gemini-3.5-flash'
const FALLBACK_MODEL = 'gemini-3.5-flash-lite'
const DEPRECATED_MODELS = new Set(['gemini-2.5-flash-lite', 'gemini-2.5-flash'])

function normalizeModelChoice(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim()
  if (!trimmed || DEPRECATED_MODELS.has(trimmed)) {
    return fallback
  }
  return trimmed
}

/**
 * Token-bucket rate limiter protecting Gemini Free Tier RPM quotas.
 */
export class TokenBucketLimiter {
  private tokens: number
  private lastRefillAt: number

  constructor(
    private readonly maxTokens = 10,
    private readonly refillPerMinute = 10
  ) {
    this.tokens = maxTokens
    this.lastRefillAt = Date.now()
  }

  tryConsume(now = Date.now()): { allowed: boolean; retryAfterMs: number } {
    const elapsedMs = Math.max(0, now - this.lastRefillAt)
    const refillRatePerMs = this.refillPerMinute / 60_000
    this.tokens = Math.min(this.maxTokens, this.tokens + elapsedMs * refillRatePerMs)
    this.lastRefillAt = now

    if (this.tokens >= 1) {
      this.tokens -= 1
      return { allowed: true, retryAfterMs: 0 }
    }

    const needed = 1 - this.tokens
    return {
      allowed: false,
      retryAfterMs: Math.ceil(needed / refillRatePerMs)
    }
  }
}

const DRAFTING_PATTERN =
  /\b(write|draft|compose|reply|summarize|summary|rewrite|explain|email|letter|paragraph|bullet|outline|translate)\b/i

export function selectCascadeModel(transcript: string): string {
  const fastModel = normalizeModelChoice(process.env.GEMINI_FAST_MODEL, DEFAULT_FAST_MODEL)
  const smartModel = normalizeModelChoice(process.env.GEMINI_SMART_MODEL, DEFAULT_SMART_MODEL)
  if (transcript.length > 85 || DRAFTING_PATTERN.test(transcript)) {
    return smartModel
  }
  return fastModel
}

export class GeminiClient {
  private readonly limiter: TokenBucketLimiter
  private readonly cache = new Map<string, { plan: ActionPlan; model: string }>()
  private readonly maxCacheEntries = 100

  constructor(limiter?: TokenBucketLimiter) {
    this.limiter = limiter ?? new TokenBucketLimiter(10, 10)
  }

  isConfigured(): boolean {
    const key = process.env.GEMINI_API_KEY
    return Boolean(key && key !== 'your_gemini_api_key_here')
  }

  async resolveIntent(req: GeminiQueryRequest): Promise<GeminiQueryResult> {
    const cleaned = req.transcript.trim()
    if (!cleaned) {
      return { ok: false, error: 'Empty prompt' }
    }

    const isDrafting = DRAFTING_PATTERN.test(cleaned)
    const cacheKey = `${req.profileId}::${cleaned.toLowerCase()}`
    if (!isDrafting && this.cache.has(cacheKey)) {
      const hit = this.cache.get(cacheKey)!
      return { ok: true, plan: hit.plan, model: hit.model, cached: true }
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return { ok: false, error: 'GEMINI_API_KEY is not configured in .env' }
    }

    const budget = this.limiter.tryConsume()
    if (!budget.allowed) {
      return {
        ok: false,
        rateLimited: true,
        retryAfterMs: budget.retryAfterMs,
        error: `Busy for a moment - try again in ${Math.ceil(budget.retryAfterMs / 1000)}s`
      }
    }

    const primaryModel = selectCascadeModel(cleaned)
    const candidateModels =
      primaryModel === FALLBACK_MODEL ? [primaryModel] : [primaryModel, FALLBACK_MODEL]
    const profile = getAppProfile(req.profileId)
    const systemInstruction = buildGeminiSystemInstruction(profile, req.mode)
    const ai = new GoogleGenAI({ apiKey })

    let lastError = 'Gemini request failed'
    let sawRateLimit = false

    for (const model of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: cleaned,
          config: {
            systemInstruction,
            temperature: 0.1,
            maxOutputTokens: isDrafting ? 650 : 280,
            responseMimeType: 'application/json',
            responseJsonSchema: ACTION_PLAN_JSON_SCHEMA
          }
        })

        const rawText = response.text?.trim()
        if (!rawText) {
          lastError = 'Gemini returned an empty response'
          continue
        }

        const parsedJson: unknown = JSON.parse(rawText)
        const validated = ActionPlanSchema.safeParse(parsedJson)
        if (!validated.success) {
          return {
            ok: false,
            error: `Invalid AI action schema: ${validated.error.issues[0]?.message ?? 'unknown'}`
          }
        }

        if (!isDrafting) {
          if (this.cache.size >= this.maxCacheEntries) {
            const oldestKey = this.cache.keys().next().value
            if (oldestKey) this.cache.delete(oldestKey)
          }
          this.cache.set(cacheKey, { plan: validated.data, model })
        }

        return { ok: true, plan: validated.data, model, cached: false }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        const isTransient =
          message.includes('429') ||
          message.includes('503') ||
          message.toLowerCase().includes('quota') ||
          message.toLowerCase().includes('high demand')
        if (isTransient) sawRateLimit = true
        lastError = message
        if (!isTransient) break
      }
    }

    return {
      ok: false,
      rateLimited: sawRateLimit,
      retryAfterMs: sawRateLimit ? 15_000 : undefined,
      error: sawRateLimit
        ? 'Busy right now - fast commands still work'
        : lastError
    }
  }
}
