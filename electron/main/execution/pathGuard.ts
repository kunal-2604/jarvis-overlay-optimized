import { realpathSync } from 'node:fs'
import { isAbsolute, normalize, relative, resolve } from 'node:path'

function normalizeForComparison(p: string): string {
  const resolved = normalize(resolve(p))
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function tryRealpath(p: string): string {
  try {
    return realpathSync(p)
  } catch {
    return resolve(p)
  }
}

export interface PathCheckResult {
  allowed: boolean
  resolvedPath: string
  reason?: string
}

/**
 * Validates that a target path stays strictly inside one of the authorized `allowedRoots`,
 * preventing directory traversal (`..`) and protecting OS/system directories.
 */
export function validateSafePath(rawPath: string, allowedRoots: string[]): PathCheckResult {
  const trimmed = rawPath.trim()
  if (!trimmed) {
    return { allowed: false, resolvedPath: '', reason: 'Empty path' }
  }

  if (allowedRoots.length === 0) {
    return { allowed: false, resolvedPath: '', reason: 'No authorized directories configured' }
  }

  // Reject UNC network shares or null bytes
  if (trimmed.includes('\0') || trimmed.startsWith('\\\\')) {
    return { allowed: false, resolvedPath: '', reason: 'Network or invalid path is not permitted' }
  }

  const candidate = isAbsolute(trimmed)
    ? resolve(trimmed)
    : resolve(allowedRoots[0], trimmed)

  const realCandidate = tryRealpath(candidate)
  const normCandidate = normalizeForComparison(realCandidate)

  for (const root of allowedRoots) {
    const realRoot = tryRealpath(root)
    const normRoot = normalizeForComparison(realRoot)
    const rel = relative(normRoot, normCandidate)

    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
      return { allowed: true, resolvedPath: candidate }
    }
  }

  return {
    allowed: false,
    resolvedPath: candidate,
    reason: `Path "${candidate}" is outside authorized directories`
  }
}

export function validateSafeHttpUrl(rawUrl: string): { valid: boolean; url?: string; reason?: string } {
  const trimmed = rawUrl.trim()
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, reason: `Disallowed URL protocol: ${parsed.protocol}` }
    }
    return { valid: true, url: parsed.toString() }
  } catch {
    return { valid: false, reason: `Invalid URL: "${rawUrl}"` }
  }
}
