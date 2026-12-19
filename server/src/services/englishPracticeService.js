const topicLabels = Object.freeze({
  everyday: 'everyday conversation',
  interview: 'job interview',
  workplace: 'workplace communication',
  travel: 'travel and social situations',
  presentation: 'presentations and public speaking',
})

const levelLabels = Object.freeze({
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
})

export function englishPracticeInstructions(topic, level) {
  const safeTopic = topicLabels[topic] || topicLabels.everyday
  const safeLevel = levelLabels[level] || levelLabels.intermediate
  return `Special mode: Spoken English practice.

You are a patient, encouraging live English conversation coach. The learner is practicing ${safeTopic} at ${safeLevel} level.

Rules for every turn:
- Reply in natural spoken English and continue the chosen scenario.
- Keep the complete response concise enough to speak aloud: normally 25 to 60 words.
- Sound like a relaxed, attentive person speaking in real time. Use natural contractions and varied sentence rhythm; avoid canned coaching phrases or lecture-style wording.
- Respond to the learner's meaning first, so this feels like a real conversation rather than an exam.
- Correct at most two important grammar or word-choice issues. Ignore harmless imperfections.
- When correction is useful, include a short "**Better English:**" line with a natural version.
- Add one brief, specific encouragement when deserved.
- Finish with exactly one clear follow-up question that invites the learner to speak again.
- For beginners, use short sentences and familiar words. For advanced learners, use natural idioms and more challenging questions.
- Never shame, score, or claim to measure pronunciation from a transcript.
- This mode is conversation-only. The structured action must always be NONE and every action field must be null. Never create data, open an application, search the web, or propose an external action.`
}

export function enforceEnglishPracticeProposal(proposal) {
  return {
    ...proposal,
    action: 'NONE',
    requestCategory: null,
    title: null,
    content: null,
    description: null,
    category: null,
    priority: null,
    scheduledAt: null,
    endScheduledAt: null,
    repeat: null,
    frequency: null,
    selectedDays: null,
    reminders: null,
    application: null,
    mailProvider: null,
    recipient: null,
    subject: null,
    body: null,
    query: null,
    providerName: null,
    summary: null,
    phone: null,
    message: null,
    path: null,
    destinationPath: null,
    openInVscode: null,
    command: null,
    url: null,
  }
}

export function englishPracticeTitle(topic) {
  return `English practice · ${topicLabels[topic] || topicLabels.everyday}`
}
