import { useRef } from 'react'
import {
  IMAGE_QUALITY_OPTIONS,
  IMAGE_SIZE_OPTIONS,
  IMAGE_STUDIO_STYLES,
} from '../../utils/imageStudioHelpers.js'

export default function ImageStudioControls({
  prompt,
  style,
  size,
  quality,
  sourceImage,
  error,
  working,
  onPromptChange,
  onStyleChange,
  onSizeChange,
  onQualityChange,
  onSelectFile,
  onClearSourceImage,
  onSubmit,
}) {
  const pickerRef = useRef(null)
  const editMode = Boolean(sourceImage)

  return (
    <form className="image-studio-controls panel" onSubmit={onSubmit}>
      <div className="image-studio-mode">
        <span className={editMode ? '' : 'active'}>Generate</span>
        <span className={editMode ? 'active' : ''}>Edit</span>
      </div>
      <label className="image-prompt-label" htmlFor="image-studio-prompt">
        {editMode ? 'How should MAX edit this image?' : 'What should MAX create?'}
      </label>
      <textarea
        id="image-studio-prompt"
        value={prompt}
        onChange={(event) => onPromptChange(event.target.value)}
        maxLength="1600"
        placeholder={editMode
          ? 'For example: turn this into a warm sunset poster with a soft watercolor look'
          : 'For example: a futuristic Chennai library at sunrise, calm cinematic lighting'}
      />
      <div className="image-style-row">
        <span>Style</span>
        <div>
          {IMAGE_STUDIO_STYLES.map(([id, label]) => (
            <button
              className={style === id ? 'active' : ''}
              type="button"
              key={id}
              onClick={() => onStyleChange(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="image-selects">
        <label>
          Format
          <select value={size} onChange={(event) => onSizeChange(event.target.value)}>
            {IMAGE_SIZE_OPTIONS.map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          Quality
          <select value={quality} onChange={(event) => onQualityChange(event.target.value)}>
            {IMAGE_QUALITY_OPTIONS.map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      <input
        ref={pickerRef}
        className="sr-only"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          onSelectFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <div
        className={`image-source ${sourceImage ? 'has-image' : ''}`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          onSelectFile(event.dataTransfer.files?.[0])
        }}
      >
        {sourceImage ? (
          <>
            <img src={sourceImage.dataUrl} alt="Image to edit" />
            <div>
              <strong>{sourceImage.name}</strong>
              <button type="button" onClick={onClearSourceImage}>Remove image</button>
            </div>
          </>
        ) : (
          <>
            <strong>Want to edit an image?</strong>
            <span>Drop a PNG, JPG, or WebP here, or</span>
            <button type="button" onClick={() => pickerRef.current?.click()}>Upload image</button>
          </>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button
        className="image-generate-button"
        type="submit"
        disabled={working || prompt.trim().length < 3}
      >
        {working ? 'Creating image…' : editMode ? 'Edit image' : 'Generate image'}
      </button>
      <p className="image-studio-note">Your images are generated on demand and are not saved to MAX automatically.</p>
    </form>
  )
}
