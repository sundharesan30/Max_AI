import { classifyActionRisk } from './agentAuditService.js'

export const INTENT_DOMAINS = Object.freeze([
  'conversation',
  'internet_research',
  'computer_operation',
  'file_operation',
  'email_communication',
  'booking_research',
  'calendar_management',
  'project_development',
  'document_creation',
  'multi_step_task',
])

const PRIVATE_KEYS = new Set([
  'chainOfThought',
  'chain_of_thought',
  'rawReasoning',
  'raw_reasoning',
  'thinking',
  'internalPrompt',
  'systemInstructions',
  'secret',
  'apiKey',
  'token',
])

const BOOKING_REGEX = /\b(flights?|airfare|airlines?|trains?|irctc|railway|rail\s*tickets?|hotels?|stays?|hostels?|resorts?|buses?|redbus|movie\s*tickets?|cinema|showtimes?|book(?:ing)?\s+(?:a\s+)?(?:flight|train|hotel|room|bus|ticket|cab)|cheapest\s+(?:available\s+)?(?:laptop|phone|flight|hotel|ticket)|compare\s+(?:bus|flight|hotel|train|prices?))\b/i
const RESEARCH_REGEX = /\b(search(?:\s+the\s+web|\s+online|\s+google)?|look\s+up|find\s+(?:online|on\s+the\s+web)|latest\s+news|current\s+(?:price|weather|score|status|ceo|president|prime\s+minister|pm|cm)|compare\s+prices?|research\b|who\s+is\s+(?:the\s+)?current|today(?:'s)?\s+(?:news|weather|price|score))\b/i
const COMPUTER_REGEX = /^(?:(?:please\s+|hey\s+max[,:\s]+|okay\s+max[,:\s]+|max[,:\s]+)?(?:open|launch|start|visit|go\s+to|navigate\s+to|switch\s+to)\s+(?!(?:the\s+|my\s+)?(?:file|folder|directory|project)\b(?!\s*explorer))(?![a-z]:\\|\/|~).+)|^(?:(?:indha|intha|en|ennoda)\s+)?(?:(?:app(?:lication)?|website|site)\s+)?(?!(?:(?:indha|intha|en|ennoda)\s+)?(?:file|folder|doc(?:ument)?|project)\b)(?![a-z]:\\|\/|~).+\s+(?:open|launch|start)\s+pannu(?:nga)?[.!]?$|\b(diagnose\s+(?:error|crash|app|issue)|check\s+(?:system|desktop)\s+capabilities|installed\s+apps?)\b/i
const FILE_REGEX = /\b(?:find\s+(?:files?|(?:my\s+)?[a-z0-9_.-]+\s+project)|search\s+(?:files?|for\s+.*?\b(?:in|inside)\b|(?:[a-z]:\\|~\/|\/).*)|list\s+(?:files?|directory|folder)|read\s+(?:(?:the\s+)?file|it\b|package\.json|document|log)|create\s+(?:a\s+)?(?:file|folder)|edit\s+file|rename\s+file|move\s+file|copy\s+file|delete\s+file|remove\s+file|organize\s+(?:folder|downloads|desktop|files?)|open\s+(?:my\s+)?(?:folder|directory|workspace)|(?:file|folder|project)\s+(?:open|read|find|search|create|edit|delete)\s+pannu(?:nga)?|project\s+enga\s+iruk(?:u|ku))\b|(?:[a-z]:\\|~\/)[^\s,;]+\s+for\s+[a-z0-9_.-]+/i
const EMAIL_REGEX = /\b(email|e-mail|mail|gmail|outlook|inbox|unread\s+emails?|send\s+(?:an?\s+)?email|compose\s+(?:an?\s+)?email|draft\s+(?:an?\s+)?email|whatsapp\s+(?:message|msg)|send\s+message\s+on\s+whatsapp|(?:email|mail|whatsapp)\s+anuppu(?:nga)?)\b/i
const CALENDAR_REGEX = /\b(remind(?:er)?s?|plan\s+my\s+day|daily\s+plan|tasks?|to-?do|pending\s+tasks?|schedule\s+(?:a\s+)?(?:meeting|call|event|appointment)|calendar|routine|habits?|follow-?ups?|remind\s+pannu(?:nga)?|reminder\s+(?:vai|vaikanum|set\s+pannu))\b/i
const PROJECT_DEV_REGEX = /\b(codebase|repository|repo|npm\s+(?:test|run|build)|pytest|vitest|unit\s+tests?|diagnose\s+(?:build|test|app|project|server)|project\s+files?)\b|\b(?:fix|debug|refactor|inspect)\s+(?:the\s+|this\s+|my\s+)?(?:project|codebase|repo|build|test|app)|(?:[a-z0-9_.-]+\.(?:jsx?|tsx?|py|cjs|mjs|css|html|sql|json)\b.*\b(?:fix|debug|edit|error|bug)\b)/i
const DOCUMENT_CREATE_REGEX = /\b((?:create|generate|write|build|make|prepare|draft|export)\s+(?:a|an|me\s+a|my)?\s*(?:professional\s+)?(?:resume|cv|cover\s+letter|pdf|docx?|word\s+doc(?:ument)?|pptx?|powerpoint|presentation|slides?|deck|xlsx?|excel|spreadsheet|csv|report|proposal|business\s+plan|website|html\s+page|image|illustration|poster)|(?:resume|cv|cover\s+letter|pdf|ppt|report)\s+(?:create|ready|prepare|make)\s+pannu(?:nga)?)\b/i

function extractEmail(text) {
  return text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || ''
}

export const MAX_TOOL_STEPS = 3

const SECRET_VALUE_RE = /\b(?:sk-[a-z0-9_-]{16,}|gsk_[a-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|xoxb-[0-9A-Za-z-]+|ghp_[0-9A-Za-z]{20,}|Bearer\s+[A-Za-z0-9._~+/=-]{16,})\b/g

export function redactSensitiveToolText(value) {
  return String(value || '')
    .replace(SECRET_VALUE_RE, '[REDACTED_SECRET]')
    .replace(/^([A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASS|DATABASE_URL)[A-Z0-9_]*\s*=\s*)(.+)$/gm, '$1[REDACTED]')
}

export function actionFingerprint(actionType, payload = {}) {
  const type = String(actionType || 'NONE').toUpperCase().trim()
  if (type === 'NONE') return ''
  const norm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const base = [
    type,
    norm(payload?.path),
    norm(payload?.destinationPath),
    norm(payload?.query),
    norm(payload?.command),
    norm(payload?.application),
    norm(payload?.url),
  ]
  const extras = [
    payload?.recipient ? `to=${norm(payload.recipient)}` : '',
    payload?.date ? `date=${norm(payload.date)}` : '',
    payload?.provider ? `prov=${norm(payload.provider)}` : '',
  ].filter(Boolean)
  return (extras.length ? [...base, ...extras] : base).join('|')
}

export function isDuplicateToolAction(actionType, payload = {}, executedFingerprints = []) {
  const fp = actionFingerprint(actionType, payload)
  if (!fp || !Array.isArray(executedFingerprints) || !executedFingerprints.length) return false
  return executedFingerprints.includes(fp)
}

export function sanitizeToolObservation(raw = {}, fallbackStep = 1, maxSteps = 5) {
  const stripped = stripPrivateValues(raw || {})
  const boundedMax = Math.min(5, Math.max(1, Number(maxSteps) || MAX_TOOL_STEPS))
  const step = Math.min(boundedMax, Math.max(1, Number(stripped.step) || fallbackStep))
  const actionType = String(stripped.actionType || stripped.type || 'UNKNOWN').toUpperCase().slice(0, 60)
  const allowedStatuses = new Set(['executed', 'failed', 'cancelled', 'timed_out', 'permission_denied'])
  const status = allowedStatuses.has(stripped.status) ? stripped.status : (stripped.executed === false ? 'failed' : 'executed')

  const parts = []
  if (stripped.summary) {
    parts.push(redactSensitiveToolText(stripped.summary))
  } else {
    if (stripped.path) parts.push(`Path: ${stripped.path}`)
    if (Array.isArray(stripped.items)) {
      const list = stripped.items.slice(0, 25).map((i) => `${i?.kind === 'directory' ? '[DIR]' : '[FILE]'} ${i?.name || i?.path || ''}`)
      parts.push(`Directory items (${stripped.items.length}): ${list.join(', ')}`)
    }
    if (Array.isArray(stripped.matches)) {
      const list = stripped.matches.slice(0, 25).map((m) => m?.path || m?.name || '')
      parts.push(`Search matches (${stripped.matches.length}): ${list.join(', ')}`)
    }
    if (typeof stripped.content === 'string') {
      parts.push(`Content:\n${redactSensitiveToolText(stripped.content.slice(0, 3000))}`)
    }
    if (stripped.command) {
      parts.push(`Command \`${stripped.command}\` exited with code ${stripped.exitCode ?? 'unknown'}`)
    }
    if (stripped.stdout) parts.push(`Stdout:\n${redactSensitiveToolText(String(stripped.stdout).slice(0, 2000))}`)
    if (stripped.stderr) parts.push(`Stderr:\n${redactSensitiveToolText(String(stripped.stderr).slice(0, 1200))}`)
    if (stripped.error) parts.push(`Error: ${redactSensitiveToolText(stripped.error)}`)
  }

  const summary = redactSensitiveToolText(parts.filter(Boolean).join('\n')).slice(0, 3800) || `${actionType}: ${status}`
  return {
    step,
    actionType,
    status,
    summary,
    ...(stripped.path ? { path: String(stripped.path).slice(0, 500) } : {}),
    ...(Number.isInteger(stripped.exitCode) ? { exitCode: stripped.exitCode } : {}),
    ...(stripped.error ? { error: redactSensitiveToolText(stripped.error).slice(0, 500) } : {}),
  }
}

export function classifyIntent(message, options = {}) {
  const text = String(message || '').trim()
  if (!text) {
    return {
      primaryIntent: 'conversation',
      domains: ['conversation'],
      secondaryIntents: [],
      multiStep: false,
      confidence: 0.5,
      missingInfo: [],
      requiresApproval: false,
    }
  }

  if (options.mode === 'english_practice' || options.mode === 'study_live') {
    return {
      primaryIntent: 'conversation',
      domains: ['conversation'],
      secondaryIntents: [],
      multiStep: false,
      confidence: 0.95,
      missingInfo: [],
      requiresApproval: false,
    }
  }

  const matched = []
  if (BOOKING_REGEX.test(text)) matched.push('booking_research')
  if (DOCUMENT_CREATE_REGEX.test(text)) matched.push('document_creation')
  if (EMAIL_REGEX.test(text)) matched.push('email_communication')
  if (FILE_REGEX.test(text)) matched.push('file_operation')
  if (COMPUTER_REGEX.test(text)) matched.push('computer_operation')
  if (PROJECT_DEV_REGEX.test(text)) matched.push('project_development')
  if (CALENDAR_REGEX.test(text)) matched.push('calendar_management')
  const looksLocalWorkspaceQuery = matched.includes('file_operation') || matched.includes('project_development') || /[a-z]:\\|~\//i.test(text)
  if (!looksLocalWorkspaceQuery && RESEARCH_REGEX.test(text)) matched.push('internet_research')

  const uniqueDomains = [...new Set(matched)]
  const hasSequentialCue = /\b(?:and\s+then|after\s+that|followed\s+by|then\s+(?:send|save|email|create|open|export|schedule)|also\s+(?:send|save|email|create|open|remind))\b/i.test(text)
  const operationalDomains = uniqueDomains.filter((d) => !(d === 'internet_research' && uniqueDomains.includes('booking_research')))
  const multiStep = operationalDomains.length >= 2 || (operationalDomains.length >= 1 && hasSequentialCue)

  const primaryIntent = multiStep
    ? 'multi_step_task'
    : (uniqueDomains[0] || 'conversation')
  const domains = uniqueDomains.length ? uniqueDomains : ['conversation']
  const secondaryIntents = multiStep ? uniqueDomains : uniqueDomains.slice(1)

  const missingInfo = []
  if (domains.includes('email_communication') && /\b(send|compose|draft|write|prepare)\b/i.test(text) && !extractEmail(text) && !/\bwhatsapp\b/i.test(text)) {
    missingInfo.push('recipient_email')
  }
  if (domains.includes('booking_research') && /\b(flight|train|bus)\b/i.test(text) && !/\bfrom\b.+\bto\b/i.test(text) && !/\bto\s+[A-Z]/i.test(text)) {
    missingInfo.push('destination_or_origin')
  }

  const requiresApproval = domains.some((domain) => [
    'computer_operation',
    'file_operation',
    'email_communication',
    'booking_research',
    'project_development',
    'calendar_management',
  ].includes(domain))

  return {
    primaryIntent,
    domains,
    secondaryIntents,
    multiStep,
    confidence: uniqueDomains.length ? Math.min(0.95, 0.72 + uniqueDomains.length * 0.08) : 0.75,
    missingInfo,
    requiresApproval,
  }
}

const APP_WEBSITE_LAUNCH_ACTIONS = new Set([
  'OPEN_APPLICATION',
  'OPEN_URL',
  'OPEN_YOUTUBE',
  'WEB_SEARCH',
  'OPEN_COLLEGE_MAIL',
  'OPEN_MAIL_WEB',
])

const LOW_RISK_READ_ACTIONS = new Set([
  'LIST_DIRECTORY',
  'SEARCH_FILES',
  'READ_FILE',
  'OPEN_FOLDER',
  'OPEN_FILE_PATH',
  'READ_EMAILS',
  'SEARCH_EMAILS',
  'LIST_CALENDAR_EVENTS',
  'WEB_RESEARCH',
])

export function permissionCategoryForAction(actionType) {
  const normalized = String(actionType || 'NONE').toUpperCase()
  if (normalized === 'NONE') return 'none'
  if (APP_WEBSITE_LAUNCH_ACTIONS.has(normalized)) return 'app_website_launch'
  if (LOW_RISK_READ_ACTIONS.has(normalized)) return 'low_risk_read'
  return 'high_risk'
}

export function evaluateOrchestrationPermissions(classification, context = {}, proposedAction = null) {
  const perms = context?.agentPermissions || {}
  const trustedFolders = Array.isArray(perms.trustedFolders) ? perms.trustedFolders : []
  const allowedApps = Array.isArray(perms.allowedApps) ? perms.allowedApps : []
  const connectedServices = Array.isArray(context?.connectedServices) ? context.connectedServices : []
  const domains = classification?.domains || ['conversation']
  const missingRequirements = []
  const hints = []

  if ((domains.includes('file_operation') || domains.includes('project_development')) && !trustedFolders.length) {
    const hasExplicitPath = /[a-z]:\\|\//i.test(String(proposedAction?.path || ''))
    if (!hasExplicitPath || proposedAction === null) {
      missingRequirements.push('trusted_folder')
    }
    hints.push('No trusted desktop folders are configured yet; the user can pick a trusted folder inline before local inspection.')
  }
  if (domains.includes('email_communication')) {
    const anyConnectedMail = connectedServices.some((c) => c.connected)
    const anyOAuthConfigured = connectedServices.some((c) => c.oauthConfigured)
    if (!anyConnectedMail) {
      hints.push(
        anyOAuthConfigured
          ? 'No Gmail/Outlook account is connected yet; the user can link an account in Connected apps, or use draft/webmail fallback.'
          : 'Gmail/Outlook OAuth server credentials (GOOGLE_OAUTH_CLIENT_ID/SECRET or MICROSOFT_OAUTH_CLIENT_ID/SECRET) are not configured; clearly state this limitation and never invent inbox emails.',
      )
    }
  }
  if (domains.includes('computer_operation')) {
    hints.push(
      perms.allowAppWebsiteLaunch === false
        ? 'App & website launching currently asks for confirmation before opening targets.'
        : 'Standing permission active for launching installed apps and websites.',
    )
  }

  const actionType = proposedAction?.action || proposedAction?.type || 'NONE'
  const category = permissionCategoryForAction(actionType)
  const riskLevel = actionType !== 'NONE'
    ? classifyActionRisk(actionType)
    : classification.requiresApproval
      ? 'MEDIUM'
      : 'LOW'

  let approvalRequired = false
  if (actionType !== 'NONE') {
    if (category === 'app_website_launch') {
      approvalRequired = perms.allowAppWebsiteLaunch === false
    } else if (category === 'low_risk_read') {
      approvalRequired = !perms.autoApproveLowRisk
    } else {
      // Purchases, bookings, emails, messages, deletes, commands, writes, and security mutations always require explicit approval
      approvalRequired = true
    }
  }

  return {
    allowed: missingRequirements.length === 0,
    category,
    riskLevel,
    approvalRequired,
    missingRequirements,
    trustedFolderCount: trustedFolders.length,
    connectedProviderCount: connectedServices.filter((c) => c.connected).length,
    allowedAppCount: allowedApps.length,
    hints,
  }
}

function intentDisplayLabel(intent) {
  const labels = {
    conversation: 'Conversational answer',
    internet_research: 'Web research',
    computer_operation: 'Computer control',
    file_operation: 'File & folder operation',
    email_communication: 'Messaging & email',
    booking_research: 'Booking & travel search',
    calendar_management: 'Tasks, reminders & schedule',
    project_development: 'Project & code workspace',
    document_creation: 'Document & deliverable creation',
    multi_step_task: 'Multi-step assistant workflow',
  }
  return labels[intent] || 'Assistant request'
}

export function buildExecutionPlan({
  classification,
  permissionCheck,
  proposal = null,
  status = null,
  action = null,
  hasAttachments = false,
  documentContext = '',
} = {}) {
  const steps = []

  steps.push({
    id: 'intent',
    label: intentDisplayLabel(classification.primaryIntent),
    detail: classification.domains.length > 1
      ? `Coordinating: ${classification.domains.map(intentDisplayLabel).join(' + ')}`
      : 'Classified request domain cleanly',
    status: 'completed',
    riskLevel: 'LOW',
  })

  steps.push({
    id: 'permissions',
    label: 'Context & permission check',
    detail: permissionCheck.hints[0] || 'Account ownership and safety rules verified',
    status: permissionCheck.allowed ? 'completed' : 'blocked',
    riskLevel: permissionCheck.riskLevel,
  })

  if (documentContext || hasAttachments) {
    steps.push({
      id: 'grounding',
      label: 'File & knowledge grounding',
      detail: documentContext ? 'Matched relevant document passages' : 'Prepared attached input context',
      status: 'completed',
      riskLevel: 'LOW',
    })
  }

  if (classification.domains.includes('internet_research') || classification.domains.includes('booking_research')) {
    steps.push({
      id: 'research',
      label: 'Live search & option check',
      detail: status?.issue
        ? 'Live lookup unavailable or constrained — disclosed uncertainty'
        : 'Checked real search / booking sources',
      status: status?.issue ? 'warning' : 'completed',
      riskLevel: 'LOW',
    })
  }

  if (action && proposal?.action && proposal.action !== 'NONE') {
    const needsApproval = permissionCheck?.approvalRequired !== false
    steps.push({
      id: 'action',
      label: needsApproval
        ? `Prepared ${proposal.action.replaceAll('_', ' ').toLowerCase()}`
        : `Launching ${proposal.action.replaceAll('_', ' ').toLowerCase()}`,
      detail: needsApproval
        ? 'Awaiting your explicit confirmation before execution'
        : 'Authorized under standing permission',
      status: needsApproval ? 'awaiting_approval' : 'completed',
      riskLevel: permissionCheck.riskLevel,
    })
  } else {
    steps.push({
      id: 'response',
      label: 'Delivered assistant response',
      detail: status?.model ? `Generated with ${status.model}` : 'Handled locally',
      status: status?.issue ? 'warning' : 'completed',
      riskLevel: 'LOW',
    })
  }

  return steps
}

export function verifyOrchestrationResult({ classification, permissionCheck, proposal, status, action } = {}) {
  const providerIssue = status?.mode === 'local' ? status?.issue : null
  if (providerIssue && !proposal?.localHandled) {
    return {
      verified: false,
      recovered: false,
      awaitingApproval: false,
      fallbackUsed: false,
      note: status?.message || 'Provider unavailable; recovery advice provided.',
    }
  }
  if (classification?.missingInfo?.length && (!action && proposal?.action === 'NONE')) {
    return {
      verified: true,
      recovered: true,
      awaitingApproval: false,
      fallbackUsed: Boolean(status?.fallbackActive),
      note: 'Requested missing required details before preparing an action.',
    }
  }
  if (action) {
    const awaitingApproval = permissionCheck ? Boolean(permissionCheck.approvalRequired) : true
    return {
      verified: true,
      recovered: false,
      awaitingApproval,
      fallbackUsed: Boolean(status?.fallbackActive),
      note: awaitingApproval
        ? 'Pending explicit idempotent user confirmation.'
        : 'Executed under standing permission.',
    }
  }
  return {
    verified: true,
    recovered: Boolean(status?.fallbackActive || proposal?.localHandled),
    awaitingApproval: false,
    fallbackUsed: Boolean(status?.fallbackActive),
    note: status?.fallbackActive ? status.message : 'Verified against active bounds.',
  }
}

function stripPrivateValues(value) {
  if (Array.isArray(value)) return value.map(stripPrivateValues)
  if (!value || typeof value !== 'object') return value
  const clean = {}
  for (const [key, item] of Object.entries(value)) {
    if (PRIVATE_KEYS.has(key)) continue
    clean[key] = stripPrivateValues(item)
  }
  return clean
}

export function sanitizeOrchestrationReport(report) {
  const stripped = stripPrivateValues(report || {})
  const safeSteps = (Array.isArray(stripped.steps) ? stripped.steps : []).map((step) => ({
    id: String(step.id || 'step').slice(0, 40),
    label: String(step.label || 'Step').slice(0, 120),
    detail: step.detail ? String(step.detail).slice(0, 220) : '',
    status: ['completed', 'pending', 'running', 'awaiting_approval', 'warning', 'blocked', 'failed'].includes(step.status)
      ? step.status
      : 'completed',
    riskLevel: ['LOW', 'MEDIUM', 'HIGH'].includes(step.riskLevel) ? step.riskLevel : 'LOW',
  }))

  return {
    intent: INTENT_DOMAINS.includes(stripped.intent) ? stripped.intent : 'conversation',
    domains: Array.isArray(stripped.domains) ? stripped.domains.filter((d) => INTENT_DOMAINS.includes(d)) : ['conversation'],
    multiStep: Boolean(stripped.multiStep),
    visibleToUser: Boolean(stripped.visibleToUser),
    confidence: typeof stripped.confidence === 'number' ? Number(stripped.confidence.toFixed(2)) : 0.75,
    missingInfo: Array.isArray(stripped.missingInfo) ? stripped.missingInfo.slice(0, 6) : [],
    summary: String(stripped.summary || '').slice(0, 240),
    steps: safeSteps,
    verification: stripped.verification || { verified: true, awaitingApproval: false, recovered: false, fallbackUsed: false, note: '' },
  }
}

export function orchestrateTurnPrecheck({ message, context, mode = 'default', hasAttachments = false } = {}) {
  const classification = classifyIntent(message, { mode, hasAttachments })
  const permissionCheck = evaluateOrchestrationPermissions(classification, context)
  return {
    classification,
    permissionCheck,
    context,
  }
}

export function buildOrchestratorPromptHint(precheck) {
  if (!precheck?.classification) return ''
  const { classification, permissionCheck } = precheck
  const lines = []
  if (classification.missingInfo.length) {
    lines.push(`\nMissing details needed before executing: ${classification.missingInfo.join(', ')}. Ask the user naturally in their language rather than guessing.`)
  }
  if (classification.primaryIntent !== 'conversation' && permissionCheck?.hints?.length) {
    lines.push(`\nAction constraints: ${permissionCheck.hints.join(' ')}`)
  }
  return lines.join('')
}

export function finalizeOrchestration({
  precheck,
  proposal,
  status,
  action = null,
  hasAttachments = false,
  documentContext = '',
} = {}) {
  const classification = precheck?.classification || classifyIntent('')
  const permissionCheck = evaluateOrchestrationPermissions(classification, precheck?.context || {}, proposal)
  const needsApproval = Boolean(action && permissionCheck.approvalRequired)
  const isImmediateLaunch = permissionCheck.category === 'app_website_launch' && !permissionCheck.approvalRequired
  const visibleToUser = Boolean(
    needsApproval
    || (proposal?.action && proposal.action !== 'NONE' && permissionCheck.approvalRequired)
    || (!isImmediateLaunch && classification.multiStep && classification.primaryIntent !== 'conversation')
    || (hasAttachments && documentContext)
  )

  const internalSteps = buildExecutionPlan({
    classification,
    permissionCheck,
    proposal,
    status,
    action,
    hasAttachments,
    documentContext,
  })
  const verification = verifyOrchestrationResult({ classification, permissionCheck, proposal, status, action })

  if (process.env.NODE_ENV === 'development') {
    console.debug('[max-orchestrator]', JSON.stringify({
      intent: classification.primaryIntent,
      domains: classification.domains,
      model: status?.model || null,
      provider: status?.provider || null,
      visibleToUser,
      steps: internalSteps.map((s) => `${s.id}:${s.status}`),
    }))
  }

  const userSteps = visibleToUser
    ? internalSteps.filter((step) => !['intent', 'permissions'].includes(step.id))
    : []

  const summary = !visibleToUser
    ? ''
    : action && proposal?.action && proposal.action !== 'NONE'
      ? `Prepared ${proposal.action.replaceAll('_', ' ').toLowerCase()} for approval`
      : documentContext
        ? 'Grounded response with selected documents'
        : intentDisplayLabel(classification.primaryIntent)

  return sanitizeOrchestrationReport({
    intent: classification.primaryIntent,
    domains: classification.domains,
    multiStep: classification.multiStep,
    visibleToUser,
    confidence: classification.confidence,
    missingInfo: classification.missingInfo,
    summary,
    steps: userSteps,
    verification,
  })
}
