export const MAX_TOOL_STEPS = 3

const LOW_RISK_AUTO_ACTIONS = new Set([
  'OPEN_APPLICATION',
  'OPEN_URL',
  'OPEN_COLLEGE_MAIL',
  'OPEN_MAIL_WEB',
  'OPEN_YOUTUBE',
  'WEB_SEARCH',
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

const TOOL_LOOP_OBSERVABLE_ACTIONS = new Set([
  'LIST_DIRECTORY',
  'SEARCH_FILES',
  'READ_FILE',
  'CREATE_FOLDER',
  'CREATE_FILE',
  'EDIT_FILE',
  'RENAME_FILE',
  'MOVE_FILE',
  'COPY_FILE',
  'DELETE_FILE',
  'ORGANIZE_FOLDER',
  'RUN_PROJECT_COMMAND',
  'DIAGNOSE_ERROR',
  'READ_EMAILS',
  'SEARCH_EMAILS',
  'LIST_CALENDAR_EVENTS',
  'WEB_RESEARCH',
])

export function isLowRiskAutoAction(action) {
  return LOW_RISK_AUTO_ACTIONS.has(action)
}

export function shouldAutoRunAssistantAction(action, enabled) {
  return enabled === true && isLowRiskAutoAction(action)
}

export function isLowRiskReadAction(action) {
  return LOW_RISK_READ_ACTIONS.has(String(action || '').toUpperCase())
}

export function shouldFeedToolObservationBack(action) {
  return TOOL_LOOP_OBSERVABLE_ACTIONS.has(String(action || '').toUpperCase())
}

export function shouldAutoRunProposal(proposal, settings = {}) {
  if (!proposal?.action) return false
  if (proposal.permissionCategory === 'high_risk') return false
  const standingLaunchAllowed = settings.allowAppWebsiteLaunch !== false && settings.autoRunSafeActions !== false
  if (shouldAutoRunAssistantAction(proposal.action, standingLaunchAllowed)) {
    return true
  }
  if (
    settings.autoApproveLowRisk === true
    && proposal.permissionCategory === 'low_risk_read'
    && proposal.riskLevel === 'LOW'
    && proposal.autoExecute === true
    && isLowRiskReadAction(proposal.action)
  ) {
    return true
  }
  return false
}

export function clientActionFingerprint(actionType, payload = {}) {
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

export function isTrustedFolderMissingError(error) {
  const msg = String(error?.message || error || '')
  return /no trusted folders are configured|outside your trusted folders/i.test(msg)
}

export function buildClientToolObservation(step, actionType, outcome = null, error = null, maxSteps = 5) {
  const type = String(actionType || outcome?.actionType || outcome?.type || 'ACTION').toUpperCase()
  const boundedMax = Math.min(5, Math.max(1, Number(maxSteps) || MAX_TOOL_STEPS))
  const safeStep = Math.min(boundedMax, Math.max(1, Number(step) || 1))
  if (!error && outcome?.serverToolObservation) {
    return {
      ...outcome.serverToolObservation,
      step: safeStep,
      actionType: String(outcome.serverToolObservation.actionType || type).toUpperCase(),
    }
  }
  if (error) {
    const errText = String(error?.message || error || 'Tool execution failed').slice(0, 500)
    const status = error?.code === 'CANCELLED' || /cancel/i.test(errText)
      ? 'cancelled'
      : error?.code === 'EXECUTION_TIMEOUT' || /timed?\s*out/i.test(errText)
        ? 'timed_out'
        : /trusted folders|blocked|permission|denied/i.test(errText)
          ? 'permission_denied'
          : 'failed'
    return {
      step: safeStep,
      actionType: type,
      status,
      summary: `${type} failed (${status}): ${errText}`.slice(0, 3800),
      ...(outcome?.path ? { path: String(outcome.path).slice(0, 500) } : {}),
      error: errText,
    }
  }
  const parts = []
  if (outcome?.path) parts.push(`Path: ${outcome.path}`)
  if (Array.isArray(outcome?.items)) {
    const items = outcome.items.slice(0, 25).map((i) => `${i.kind === 'directory' ? '[DIR]' : '[FILE]'} ${i.name}`)
    parts.push(`Directory items (${outcome.items.length}): ${items.join(', ')}`)
  }
  if (Array.isArray(outcome?.matches)) {
    const matches = outcome.matches.slice(0, 25).map((m) => m.path || m.name)
    parts.push(`Search matches (${outcome.matches.length}): ${matches.join(', ')}`)
  }
  if (typeof outcome?.content === 'string') {
    parts.push(`Content:\n${outcome.content.slice(0, 3000)}`)
  }
  if (outcome?.command) {
    parts.push(`Command \`${outcome.command}\` exited with code ${outcome.exitCode ?? 'unknown'}`)
  }
  if (outcome?.stdout) parts.push(`Stdout:\n${String(outcome.stdout).slice(0, 2000)}`)
  if (outcome?.stderr) parts.push(`Stderr:\n${String(outcome.stderr).slice(0, 1000)}`)
  if (!parts.length && outcome?.label) parts.push(String(outcome.label))
  return {
    step: safeStep,
    actionType: type,
    status: outcome?.executed === false ? 'failed' : 'executed',
    summary: (parts.filter(Boolean).join('\n') || `${type} completed`).slice(0, 3800),
    ...(outcome?.path ? { path: String(outcome.path).slice(0, 500) } : {}),
    ...(Number.isInteger(outcome?.exitCode) ? { exitCode: outcome.exitCode } : {}),
  }
}
