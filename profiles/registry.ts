import type { ProfileId } from '../src/core/types'
import { browserProfile, gdocsProfile, wordWebProfile } from './browser.profile'
import { excelProfile } from './excel.profile'
import { genericProfile } from './generic.profile'
import { powerpointProfile } from './powerpoint.profile'
import type { AppProfile } from './types'
import { wordProfile } from './word.profile'

const PROFILE_REGISTRY: Record<ProfileId, AppProfile> = {
  word: wordProfile,
  excel: excelProfile,
  powerpoint: powerpointProfile,
  gdocs: gdocsProfile,
  word_web: wordWebProfile,
  browser: browserProfile,
  generic: genericProfile
}

export function getAppProfile(profileId: ProfileId): AppProfile {
  return PROFILE_REGISTRY[profileId] ?? genericProfile
}

export function getAllProfiles(): AppProfile[] {
  return Object.values(PROFILE_REGISTRY)
}
