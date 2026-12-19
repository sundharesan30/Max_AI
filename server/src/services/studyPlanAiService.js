import OpenAI from 'openai'
import { z } from 'zod'
import { getEnv } from '../config/env.js'
import { assistantProviderConfig } from './assistantService.js'
import { withProviderControl } from './aiRequestManager.js'
import { searchRelevantMemories, formatMemoriesForContext } from './memoryService.js'

export const aiEnhancedItemSchema = z.object({
  index: z.number().int().nonnegative(),
  reason: z.string().max(500).optional(),
  strategy: z.string().max(1000).optional(),
  recommendedTechnique: z.string().max(200).optional(),
})

export const aiEnhancedPlanSchema = z.object({
  summary: z.string().max(1000).optional(),
  items: z.array(aiEnhancedItemSchema).optional(),
})

/**
 * Enhances a deterministic study plan with AI personalization and reasoning.
 * Gracefully falls back to the deterministic plan if AI is unavailable or fails.
 */
export async function enhancePlanWithAi(userId, deterministicPlan) {
  try {
    const env = getEnv()
    const provider = env.GROQ_API_KEY
      ? 'groq'
      : env.OPENAI_API_KEY
        ? 'openai'
        : env.GEMINI_API_KEY
          ? 'gemini'
          : null

    if (!provider) {
      return deterministicPlan
    }

    const config = assistantProviderConfig(env, provider)
    if (!config || !config.apiKey) {
      return deterministicPlan
    }

    // Retrieve relevant user preferences & profile from Memory Engine v2
    const memories = await searchRelevantMemories(userId, 'study plan exam routine preferences learning', 5).catch(() => [])
    const memoryContext = formatMemoriesForContext(memories)

    // Prepare compact summary of items for LLM
    const itemsSummary = (deterministicPlan.items || []).slice(0, 15).map((item, idx) => ({
      index: idx,
      subject: item.subjectName,
      topic: item.topicTitle,
      type: item.sessionType,
      duration: `${item.durationMinutes}m`,
      time: `${item.startTime}-${item.endTime}`,
      defaultReason: item.reason,
    }))

    const client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      timeout: 12_000,
      maxRetries: 0,
    })

    const systemPrompt = [
      'You are the academic coach for MAX.',
      'You are given a deterministically calculated study schedule with hard-constrained time blocks.',
      'HARD CONSTRAINTS: DO NOT modify the schedule dates, times, durations, or subjects.',
      'YOUR TASK: Provide personalized pedagogical coaching for each study block based on user memories (e.g. learning style, subject difficulty, preferred methods).',
      memoryContext,
      'OUTPUT INSTRUCTION: Respond ONLY with valid JSON matching this schema:',
      '{"summary": "string", "items": [{"index": number, "reason": "concise rationale", "strategy": "concrete action steps for this block", "recommendedTechnique": "e.g. Active Recall, Feynman, Pomodoro"}]}',
    ].filter(Boolean).join('\n\n')

    const userMessage = JSON.stringify({
      planMode: deterministicPlan.mode,
      totalMinutes: deterministicPlan.totalMinutes,
      items: itemsSummary,
    })

    const { value: response } = await withProviderControl(
      { provider, model: config.model, operation: 'study_plan', maxConcurrency: 2, maxRetries: 1 },
      ({ signal }) => client.chat.completions.create({
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.3,
        max_tokens: 1200,
      }, { signal }),
    )

    const rawContent = response.choices?.[0]?.message?.content
    if (!rawContent) return deterministicPlan

    const parsed = aiEnhancedPlanSchema.safeParse(JSON.parse(rawContent))
    if (!parsed.success || !parsed.data) {
      return deterministicPlan
    }

    const { summary, items: enhancedItems } = parsed.data
    const enhancedPlan = { ...deterministicPlan }

    if (summary) {
      enhancedPlan.description = summary
    }

    if (Array.isArray(enhancedItems) && enhancedItems.length > 0) {
      const enhancementMap = new Map(enhancedItems.map((e) => [e.index, e]))
      enhancedPlan.items = enhancedPlan.items.map((origItem, idx) => {
        const enh = enhancementMap.get(idx)
        if (!enh) return origItem

        const newNotesParts = []
        if (enh.recommendedTechnique) newNotesParts.push(`Technique: ${enh.recommendedTechnique}`)
        if (enh.strategy) newNotesParts.push(enh.strategy)

        return {
          ...origItem,
          reason: enh.reason || origItem.reason,
          notes: newNotesParts.length > 0 ? newNotesParts.join('\n') : origItem.notes,
        }
      })
    }

    return enhancedPlan
  } catch (error) {
    // Non-blocking fallback: Never let AI failure disrupt study plan generation
    return deterministicPlan
  }
}
