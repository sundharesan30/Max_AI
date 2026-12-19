import { useEffect, useState } from 'react'
import { Download, ExternalLink, Maximize2, X } from 'lucide-react'
import { attachmentImageSrc } from '../../utils/assistantImages.js'

export default function MessageMediaGallery({
  attachments = [],
  messageId = 'msg',
  variant = 'assistant',
  onSaveImage = null,
}) {
  const imageItems = (Array.isArray(attachments) ? attachments : []).filter(
    (item) => item && ['image', 'web_image', 'generated_image'].includes(item.kind),
  )
  const [failedKeys, setFailedKeys] = useState(() => new Set())
  const [loadedKeys, setLoadedKeys] = useState(() => new Set())
  const [savingKey, setSavingKey] = useState('')
  const [lightboxItem, setLightboxItem] = useState(null)

  useEffect(() => {
    if (!lightboxItem) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape') setLightboxItem(null)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [lightboxItem])

  if (!imageItems.length) return null

  const triggerSave = async (item, itemKey) => {
    if (!onSaveImage || savingKey) return
    setSavingKey(itemKey)
    try {
      await onSaveImage(item)
    } finally {
      setSavingKey('')
    }
  }

  return (
    <>
      <div
        className={`assistant-media-gallery ${variant} ${imageItems.length === 1 ? 'single' : 'grid'}`}
        aria-label={variant === 'user' ? 'Attached images' : 'Visual results'}
      >
        {imageItems.map((item, index) => {
          const itemKey = `${messageId}-${item.id || item.mediaId || item.name || 'img'}-${index}`
          const src = attachmentImageSrc(item)
          const isFailed = !src || failedKeys.has(itemKey)
          const isLoaded = loadedKeys.has(itemKey)
          const label = item.title || item.name || 'Image'
          const sourceHref = /^https?:\/\//i.test(String(item.sourceUrl || '')) ? item.sourceUrl : ''
          const canSave = Boolean(onSaveImage && (item.kind === 'generated_image' || item.kind === 'image'))

          return (
            <figure className={`assistant-media-card ${item.kind || 'image'}`} key={itemKey}>
              {isFailed ? (
                <div className="assistant-media-fallback" role="note">
                  <span>Image unavailable</span>
                  {sourceHref && (
                    <a href={sourceHref} target="_blank" rel="noopener noreferrer">
                      Open source ↗
                    </a>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className={`assistant-media-thumb-btn ${isLoaded ? 'loaded' : 'loading'}`}
                  onClick={() => setLightboxItem({ ...item, resolvedSrc: src, key: itemKey })}
                  title={`Open full preview of ${label}`}
                  aria-label={`Preview ${label}`}
                >
                  <img
                    src={src}
                    alt={label}
                    onLoad={() => setLoadedKeys((prev) => new Set(prev).add(itemKey))}
                    onError={() => setFailedKeys((prev) => new Set(prev).add(itemKey))}
                  />
                  <span className="assistant-media-zoom-hint" aria-hidden="true">
                    <Maximize2 size={13} />
                  </span>
                </button>
              )}

              <figcaption className="assistant-media-meta">
                <div className="assistant-media-meta-text">
                  <strong title={label}>{label}</strong>
                  {item.kind === 'generated_image' && (item.providerLabel || item.model) && (
                    <small>{[item.providerLabel, item.model].filter(Boolean).join(' · ')}</small>
                  )}
                  {item.kind === 'web_image' && (
                    <small>{item.sourceName || 'Web source'}</small>
                  )}
                </div>
                <div className="assistant-media-actions">
                  {sourceHref && (
                    <a
                      className="assistant-media-action-link"
                      href={sourceHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Open original source (${item.sourceName || 'web'})`}
                    >
                      <ExternalLink size={12} />
                      <span>Source</span>
                    </a>
                  )}
                  {canSave && !isFailed && (
                    <button
                      type="button"
                      className="assistant-media-action-btn"
                      disabled={savingKey === itemKey}
                      onClick={() => triggerSave(item, itemKey)}
                      title="Save image to computer"
                    >
                      <Download size={12} />
                      <span>{savingKey === itemKey ? 'Saving…' : 'Save'}</span>
                    </button>
                  )}
                </div>
              </figcaption>
            </figure>
          )
        })}
      </div>

      {lightboxItem && (
        <div
          className="assistant-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.title || lightboxItem.name || 'Image preview'}
          onClick={() => setLightboxItem(null)}
        >
          <div className="assistant-lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <header className="assistant-lightbox-header">
              <div>
                <strong>{lightboxItem.title || lightboxItem.name || 'Image preview'}</strong>
                {lightboxItem.sourceName && (
                  <small className="muted" style={{ display: 'block' }}>{lightboxItem.sourceName}</small>
                )}
                {lightboxItem.providerLabel && (
                  <small className="muted" style={{ display: 'block' }}>
                    {lightboxItem.providerLabel}{lightboxItem.model ? ` · ${lightboxItem.model}` : ''}
                  </small>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {/^https?:\/\//i.test(String(lightboxItem.sourceUrl || '')) && (
                  <a
                    className="button secondary compact"
                    href={lightboxItem.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={13} />
                    <span>Open Source</span>
                  </a>
                )}
                {onSaveImage && (lightboxItem.kind === 'generated_image' || lightboxItem.kind === 'image') && (
                  <button
                    type="button"
                    className="button primary compact"
                    disabled={Boolean(savingKey)}
                    onClick={() => triggerSave(lightboxItem, lightboxItem.key)}
                  >
                    <Download size={13} />
                    <span>{savingKey ? 'Saving…' : 'Save Image'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="button ghost compact"
                  aria-label="Close preview"
                  onClick={() => setLightboxItem(null)}
                >
                  <X size={16} />
                </button>
              </div>
            </header>
            <div className="assistant-lightbox-body">
              <img
                src={lightboxItem.resolvedSrc}
                alt={lightboxItem.title || lightboxItem.name || 'Full size preview'}
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
