import 'dotenv/config'
import { z } from 'zod'

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  DATABASE_URL: z.string().url().startsWith('postgresql://'),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_ORIGIN: z.string().default('http://127.0.0.1:5180,http://localhost:5180,http://127.0.0.1:5173,http://localhost:5173,mymate://app'),
  ASSISTANT_PROVIDER: z.enum(['openai', 'groq', 'gemini', 'anthropic', 'deepseek', 'mistral', 'openrouter', 'custom']).default('openai'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().min(1).default('gpt-4o-mini'),
  OPENAI_IMAGE_MODEL: z.string().min(1).default('gpt-image-1'),
  OPENAI_TRANSCRIPTION_MODEL: z.string().min(1).default('whisper-1'),
  OPENAI_TTS_MODEL: z.string().min(1).default('gpt-4o-mini-tts'),
  OPENAI_CUSTOM_VOICE_ID: z.union([
    z.literal(''),
    z.string().regex(/^voice_[A-Za-z0-9_-]+$/),
  ]).optional().default(''),
  OPENAI_MODELS: z.string().max(1200).optional().default(''),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().min(1).default('openai/gpt-oss-20b'),
  GROQ_FALLBACK_MODEL: z.string().min(1).default('openai/gpt-oss-120b'),
  GROQ_MODELS: z.string().max(1200).optional().default(''),
  GROQ_VISION_MODEL: z.string().min(1).default('qwen/qwen3.8-27b'),
  GROQ_TRANSCRIPTION_MODEL: z.string().min(1).default('whisper-large-v3'),
  GROQ_TTS_MODEL: z.string().min(1).default('canopylabs/orpheus-v1-english'),
  GROQ_TTS_VOICE: z.enum(['autumn', 'diana', 'hannah', 'austin', 'daniel', 'troy']).default('hannah'),
  VOICE_PROVIDER: z.enum(['auto', 'openai', 'groq']).default('auto'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().min(1).default('gemini-3.6-flash'),
  GEMINI_MODELS: z.string().max(1200).optional().default(''),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  ANTHROPIC_MODEL: z.string().min(1).default('claude-sonnet-4-20250514'),
  ANTHROPIC_MODELS: z.string().max(1200).optional().default(''),
  DEEPSEEK_API_KEY: z.string().optional().default(''),
  DEEPSEEK_MODEL: z.string().min(1).default('deepseek-chat'),
  DEEPSEEK_MODELS: z.string().max(1200).optional().default(''),
  MISTRAL_API_KEY: z.string().optional().default(''),
  MISTRAL_MODEL: z.string().min(1).default('mistral-small-latest'),
  MISTRAL_MODELS: z.string().max(1200).optional().default(''),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_MODEL: z.string().min(1).default('openrouter/auto'),
  OPENROUTER_MODELS: z.string().max(1200).optional().default(''),
  CUSTOM_AI_BASE_URL: z.union([z.literal(''), z.string().url()]).optional().default(''),
  CUSTOM_AI_API_KEY: z.string().optional().default(''),
  CUSTOM_AI_LABEL: z.string().min(1).max(60).optional().default('Custom Endpoint'),
  CUSTOM_AI_MODEL: z.string().optional().default(''),
  CUSTOM_AI_MODELS: z.string().max(1200).optional().default(''),
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional().default(''),
  MICROSOFT_OAUTH_CLIENT_ID: z.string().optional().default(''),
  MICROSOFT_OAUTH_CLIENT_SECRET: z.string().optional().default(''),
  OAUTH_REDIRECT_BASE_URL: z.string().url().optional().default('http://127.0.0.1:5000/api/connectors'),
  BRAVE_SEARCH_API_KEY: z.string().optional().default(''),
  TAVILY_API_KEY: z.string().optional().default(''),
  SERPAPI_API_KEY: z.string().optional().default(''),
  PUBLIC_SHARE_BASE_URL: z.union([z.literal(''), z.string().url()]).optional().default(''),
  ENABLE_LEGACY_ACADEMIC_ROUTES: z.enum(['true', 'false']).optional().default('true'),
})

let cached

export function getEnv(source = process.env) {
  if (source === process.env && cached) return cached
  const result = environmentSchema.safeParse(source)
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.') || 'environment').join(', ')
    throw new Error(`Invalid server environment: ${fields}`)
  }
  if (source === process.env) cached = result.data
  return result.data
}

export function resetEnvForTests() {
  cached = undefined
}
