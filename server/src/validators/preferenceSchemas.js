import { z } from 'zod'

const safeFolderSchema = z.string().trim().min(1).max(500).refine(
  (value) => !value.includes('..') && !value.includes('\0'),
  'Folder path contains invalid characters',
)

const allowedAppSchema = z.string().trim().min(1).max(80).refine(
  (value) => !/[\0\r\n]/.test(value),
  'Application identifier contains invalid characters',
)

export const updatePreferenceSchema = z.object({
  defaultProvider: z.enum(['auto', 'openai', 'groq', 'gemini', 'anthropic', 'deepseek', 'mistral', 'openrouter', 'custom']).optional(),
  defaultModel: z.string().trim().max(120).nullable().optional(),
  memoryEnabled: z.boolean().optional(),
  autoApproveLowRisk: z.boolean().optional(),
  allowAppWebsiteLaunch: z.boolean().optional(),
  trustedFolders: z.array(safeFolderSchema).max(30).optional(),
  allowedApps: z.array(allowedAppSchema).max(40).optional(),
  defaultMailProvider: z.enum(['gmail', 'outlook']).optional(),
  defaultMailAccount: z.string().trim().email().max(254).or(z.literal('')).nullable().optional(),
  voiceRepliesEnabled: z.boolean().optional(),
  assistantVoice: z.enum(['mymate', 'autumn', 'diana', 'hannah', 'austin', 'daniel', 'troy']).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  manualLocation: z.string().trim().max(120).or(z.literal('')).nullable().optional(),
  locationPermission: z.boolean().optional(),
  minimizeToTray: z.boolean().optional(),
  launchOnStartup: z.boolean().optional(),
  globalShortcut: z.enum(['Alt+Space', 'CommandOrControl+Shift+Space', 'CommandOrControl+Alt+M', 'CommandOrControl+Shift+M']).optional(),
  wakeWordEnabled: z.boolean().optional(),
  seasonalEffectsEnabled: z.boolean().optional(),
  seasonRegion: z.enum(['india', 'northern_hemisphere', 'southern_hemisphere']).optional(),
  backgroundActivityEnabled: z.boolean().optional(),
  proactiveSuggestionsEnabled: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  quietHoursEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  briefingEnabled: z.boolean().optional(),
  briefingTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  briefingCalendar: z.boolean().optional(),
  briefingTasks: z.boolean().optional(),
  briefingReminders: z.boolean().optional(),
  briefingProjects: z.boolean().optional(),
  briefingWeather: z.boolean().optional(),
  briefingNews: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Provide at least one preference change')
