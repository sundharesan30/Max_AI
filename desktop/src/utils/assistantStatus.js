const PROVIDER_DISPLAY_NAMES = Object.freeze({
  auto: 'Auto',
  openai: 'OpenAI',
  groq: 'Groq',
  gemini: 'Gemini',
  anthropic: 'Anthropic Claude',
  deepseek: 'DeepSeek',
  mistral: 'Mistral',
  openrouter: 'OpenRouter',
  custom: 'Custom',
})

export function modelName(value) {
  if (!value) return 'AI model'
  if (/^openai\/gpt-oss-\d+b$/i.test(value)) {
    const size = value.match(/(\d+b)$/i)?.[1]?.toUpperCase()
    return `GPT-OSS ${size}`
  }
  const qwenMatch = value.match(/^qwen\/qwen(\d+(?:\.\d+)?)-(\d+b)$/i)
  if (qwenMatch) return `Qwen ${qwenMatch[1]} ${qwenMatch[2].toUpperCase()}`
  if (/^claude-/i.test(value)) {
    return value
      .replace(/^claude-/i, 'Claude ')
      .replace(/-\d{8}$/, '')
      .replace(/-/g, ' ')
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
  }
  if (/^deepseek-/i.test(value)) {
    return value.replace(/^deepseek-/i, 'DeepSeek ').replace(/-/g, ' ').replace(/\b([a-z])/g, (m) => m.toUpperCase())
  }
  if (/^gemini-/i.test(value)) {
    return value
      .replace(/^gemini-/i, 'Gemini ')
      .replace(/-/g, ' ')
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
  }
  return value
    .replace(/^gpt-/i, 'GPT-')
    .replace(/-(sol|terra|luna)$/i, (_match, tier) => ` ${tier[0].toUpperCase()}${tier.slice(1)}`)
}

export function providerName(value) {
  return PROVIDER_DISPLAY_NAMES[value] || 'AI'
}

function modelCapabilityHint(detail) {
  const caps = detail?.capabilities
  if (!caps) return ''
  const tags = []
  if (caps.vision) tags.push('Vision')
  if (caps.reasoning) tags.push('Reasoning')
  if (caps.webSearch) tags.push('Web')
  return tags.length ? ` (${tags.join(', ')})` : ''
}

export function assistantModelGroups(status) {
  const providers = Array.isArray(status?.providers) ? status.providers : []
  const defaultProvider = status?.defaultProvider || status?.provider || 'groq'
  const configuredProviders = providers.filter((p) => Boolean(p?.configured))
  const orderedProviders = [...providers].sort((left, right) => {
    if (left.configured !== right.configured) return left.configured ? -1 : 1
    if (left.id === defaultProvider) return -1
    if (right.id === defaultProvider) return 1
    return String(left.label || left.id).localeCompare(String(right.label || right.id))
  })

  const autoLabel = configuredProviders.length > 1
    ? `Auto · ${providerName(defaultProvider)} + ${configuredProviders.length - 1} ${configuredProviders.length === 2 ? 'backup' : 'backups'}`
    : `Auto · ${providerName(defaultProvider)}`

  const groups = [
    {
      id: 'auto',
      label: 'Automatic Routing',
      configured: true,
      options: [{ value: 'auto', provider: 'auto', model: null, label: autoLabel, disabled: false }],
    },
  ]

  for (const provider of orderedProviders) {
    if (!provider.configured) continue
    const models = Array.isArray(provider.models) ? provider.models : []
    const detailMap = new Map((provider.modelDetails || []).map((item) => [item.id, item]))
    if (!models.length && !provider.allowsCustomModelIds) continue

    groups.push({
      id: provider.id,
      label: provider.label || providerName(provider.id),
      configured: true,
      discoverySource: provider.discoverySource,
      options: [
        {
          value: `${provider.id}:auto`,
          provider: provider.id,
          model: null,
          label: `${provider.label || providerName(provider.id)} · Auto (${models.length})`,
          disabled: false,
        },
        ...models.map((model) => ({
          value: `${provider.id}:${model}`,
          provider: provider.id,
          model,
          label: `${modelName(model)}${modelCapabilityHint(detailMap.get(model))}`,
          disabled: false,
        })),
      ],
    })
  }
  return groups
}

export function assistantModelOptions(status) {
  const providers = Array.isArray(status?.providers) ? status.providers : []
  const defaultProvider = status?.defaultProvider || status?.provider || 'groq'
  const configuredProviderCount = providers.filter((provider) => provider.configured).length
  const orderedProviders = [...providers].sort((left, right) => {
    if (left.id === defaultProvider) return -1
    if (right.id === defaultProvider) return 1
    return left.label.localeCompare(right.label)
  })
  return [
    {
      value: 'auto',
      provider: 'auto',
      model: null,
      label: configuredProviderCount > 1
        ? `Auto · ${providerName(defaultProvider)} + ${configuredProviderCount - 1} ${configuredProviderCount === 2 ? 'backup' : 'backups'}`
        : `Auto · ${providerName(defaultProvider)}`,
      disabled: false,
    },
    ...orderedProviders.flatMap((provider) => {
      const configured = Boolean(provider.configured)
      const suffix = configured ? '' : ' — add server key'
      const models = Array.isArray(provider.models) ? provider.models : []
      return [
        {
          value: `${provider.id}:auto`,
          provider: provider.id,
          model: null,
          label: `${provider.label} · Auto (${models.length})${suffix}`,
          disabled: !configured,
        },
        ...models.map((model) => ({
          value: `${provider.id}:${model}`,
          provider: provider.id,
          model,
          label: `${provider.label} · ${modelName(model)}${suffix}`,
          disabled: !configured,
        })),
      ]
    }),
  ]
}

export function resolveAssistantModelSelection(options, value) {
  const selected = options.find((option) => option.value === value && !option.disabled)
    || options.find((option) => option.value === 'auto')
  return {
    provider: selected?.provider || 'auto',
    model: selected?.model || null,
  }
}

export function statusLabel(status, syncStatus) {
  if (syncStatus !== 'online') return { tone: 'offline', text: 'Offline' }
  if (!status) return { tone: 'checking', text: 'Checking AI' }
  if (status.mode === 'ai') {
    const pool = Number(status.modelPoolSize || 1)
    const automatic = pool > 1 ? ` · Auto ${pool}` : ''
    const fallbackNote = status.fallbackActive ? ' (Fallback)' : ''
    return {
      tone: 'ready',
      text: `${modelName(status.model)} · ${providerName(status.provider)}${automatic}${fallbackNote}`,
    }
  }
  if (status.state === 'configured') return { tone: 'checking', text: `${providerName(status.provider)} configured` }
  if (status.issue === 'attachment_processing') return { tone: 'warning', text: 'Image needs retry' }
  if (status.issue === 'rate_limit') return { tone: 'warning', text: 'Rate limited' }
  if (status.issue === 'quota') return { tone: 'warning', text: 'API limit reached' }
  if (status.issue === 'authentication') return { tone: 'warning', text: 'API key error' }
  if (status.issue === 'all_providers_unavailable') return { tone: 'warning', text: 'All AI providers unavailable' }
  return { tone: 'warning', text: 'Local mode' }
}

export function statusTitle(issue) {
  if (issue === 'quota') return 'AI answers need API credits'
  if (issue === 'authentication') return 'API key needs attention'
  if (issue === 'model_access') return 'Model access needs attention'
  if (issue === 'rate_limit') return 'AI limit remains after automatic retries'
  if (issue === 'not_configured') return 'Connect an AI model'
  if (issue === 'attachment_processing') return 'MAX could not read this attachment'
  if (issue === 'all_providers_unavailable') return 'All configured AI providers are unavailable'
  return 'AI provider unavailable'
}
