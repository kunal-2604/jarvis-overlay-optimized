import { z } from 'zod'

export const AIActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('INSERT_TEXT'),
    text: z.string().min(1)
  }),
  z.object({
    type: z.literal('RUN_PROFILE_ACTION'),
    actionId: z.string().min(1),
    repeat: z.number().int().min(1).max(10).optional()
  }),
  z.object({
    type: z.literal('SHORTCUT'),
    keys: z.array(z.string().min(1)).min(1).max(4),
    repeat: z.number().int().min(1).max(20).optional()
  }),
  z.object({
    type: z.literal('SCROLL'),
    direction: z.enum(['up', 'down']),
    amount: z.enum(['small', 'page'])
  }),
  z.object({
    type: z.literal('SET_MODE'),
    mode: z.enum(['PAUSED', 'DICTATION', 'POINTER'])
  }),
  z.object({
    type: z.literal('TOGGLE_DOCK'),
    visible: z.boolean().optional()
  }),
  z.object({
    type: z.literal('TOGGLE_SETTINGS'),
    visible: z.boolean().optional()
  }),
  z.object({
    type: z.literal('TOGGLE_PLAN_PANEL'),
    visible: z.boolean().optional()
  }),
  z.object({
    type: z.literal('TOGGLE_CAMERA'),
    enabled: z.boolean().optional()
  }),
  z.object({
    type: z.literal('TOGGLE_DWELL'),
    enabled: z.boolean().optional()
  }),
  z.object({
    type: z.literal('SET_CURSOR_SENSITIVITY'),
    level: z.enum(['low', 'med', 'high']).optional()
  }),
  z.object({
    type: z.literal('SET_CURSOR_STYLE'),
    style: z.enum(['trackpad', 'direct']).optional()
  }),
  z.object({
    type: z.literal('SET_EYE_SCROLL_SPEED'),
    speedLevel: z.enum(['slow', 'normal', 'fast', 'turbo', 'up', 'down']).optional()
  }),
  z.object({
    type: z.literal('SET_LANGUAGE'),
    language: z.enum(['en', 'hinglish', 'hi']).optional()
  }),
  z.object({
    type: z.literal('QUIT_APP')
  }),
  z.object({
    type: z.literal('TOGGLE_EYE_SCROLL'),
    enabled: z.boolean().optional()
  }),
  z.object({
    type: z.literal('CALIBRATE_EYE_SCROLL')
  }),
  z.object({
    type: z.literal('MOUSE_CLICK'),
    button: z.enum(['left', 'right', 'double'])
  }),
  z.object({
    type: z.literal('MOUSE_DOWN'),
    button: z.enum(['left', 'right'])
  }),
  z.object({
    type: z.literal('MOUSE_UP'),
    button: z.enum(['left', 'right'])
  }),
  z.object({
    type: z.literal('SET_FONT_SIZE'),
    size: z.number().int().min(6).max(144)
  }),
  z.object({
    type: z.literal('SET_FONT_NAME'),
    fontName: z.string().min(1).max(60)
  }),
  z.object({
    type: z.literal('SWITCH_APP'),
    appName: z.string().min(1).max(60)
  })
])

export const ActionPlanSchema = z.object({
  actions: z.array(AIActionSchema).min(1).max(8),
  spokenSummary: z.string().max(160).optional()
})

export type AIAction = z.infer<typeof AIActionSchema>
export type ActionPlan = z.infer<typeof ActionPlanSchema>

/**
 * JSON Schema passed to Gemini `responseJsonSchema` so structured output stays strictly constrained.
 */
export const ACTION_PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    actions: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: [
              'INSERT_TEXT',
              'RUN_PROFILE_ACTION',
              'SHORTCUT',
              'SCROLL',
              'SET_MODE',
              'TOGGLE_DOCK',
              'TOGGLE_SETTINGS',
              'TOGGLE_PLAN_PANEL',
              'TOGGLE_CAMERA',
              'TOGGLE_DWELL',
              'SET_CURSOR_SENSITIVITY',
              'SET_CURSOR_STYLE',
              'SET_EYE_SCROLL_SPEED',
              'SET_LANGUAGE',
              'QUIT_APP',
              'TOGGLE_EYE_SCROLL',
              'CALIBRATE_EYE_SCROLL',
              'MOUSE_CLICK',
              'MOUSE_DOWN',
              'MOUSE_UP',
              'SET_FONT_SIZE',
              'SET_FONT_NAME',
              'SWITCH_APP'
            ]
          },
          text: { type: 'string' },
          actionId: { type: 'string' },
          repeat: { type: 'integer' },
          keys: { type: 'array', items: { type: 'string' } },
          direction: { type: 'string', enum: ['up', 'down'] },
          amount: { type: 'string', enum: ['small', 'page'] },
          mode: { type: 'string', enum: ['PAUSED', 'DICTATION', 'POINTER'] },
          visible: { type: 'boolean' },
          enabled: { type: 'boolean' },
          level: { type: 'string', enum: ['low', 'med', 'high'] },
          style: { type: 'string', enum: ['trackpad', 'direct'] },
          speedLevel: { type: 'string', enum: ['slow', 'normal', 'fast', 'turbo', 'up', 'down'] },
          language: { type: 'string', enum: ['en', 'hinglish', 'hi'] },
          button: { type: 'string', enum: ['left', 'right', 'double'] },
          size: { type: 'integer' },
          fontName: { type: 'string' },
          appName: { type: 'string' }
        },
        required: ['type']
      }
    },
    spokenSummary: { type: 'string' }
  },
  required: ['actions']
}
