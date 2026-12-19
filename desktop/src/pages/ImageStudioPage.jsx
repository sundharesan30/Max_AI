import { useState } from 'react'
import ImageStudioControls from '../components/images/ImageStudioControls.jsx'
import ImageStudioPreview from '../components/images/ImageStudioPreview.jsx'
import { imageStudioApi } from '../services/imageStudioApi.js'
import {
  estimateBase64DataUrlBytes,
  readImageDataUrl,
  validateImageStudioFile,
} from '../utils/imageStudioHelpers.js'

export default function ImageStudioPage() {
  const [prompt, setPrompt] = useState('')
  const [style, setStyle] = useState('photorealistic')
  const [size, setSize] = useState('1024x1024')
  const [quality, setQuality] = useState('low')
  const [sourceImage, setSourceImage] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  const handleSelectFile = async (file) => {
    if (!file) return
    const validationError = validateImageStudioFile(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    try {
      setSourceImage(await readImageDataUrl(file))
    } catch (fileError) {
      setError(fileError.message)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (prompt.trim().length < 3 || working) return
    setError('')
    setWorking(true)
    try {
      const image = await imageStudioApi.create({
        prompt: prompt.trim(),
        style,
        size,
        quality,
        mode: sourceImage ? 'edit' : 'generate',
        sourceImage,
      })
      setResult(image)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setWorking(false)
    }
  }

  const handleEditResult = () => {
    if (!result?.imageDataUrl) return
    setSourceImage({
      name: 'max-image.png',
      mimeType: 'image/png',
      size: estimateBase64DataUrlBytes(result.imageDataUrl),
      dataUrl: result.imageDataUrl,
    })
    setResult(null)
    setPrompt('')
    setError('')
  }

  return (
    <section className="image-studio page-section">
      <header className="image-studio-heading">
        <p className="eyebrow">Creative workspace</p>
        <h1>Image Studio</h1>
        <p>Describe an image, choose its visual style, or upload one to transform it.</p>
      </header>
      <div className="image-studio-grid">
        <ImageStudioControls
          prompt={prompt}
          style={style}
          size={size}
          quality={quality}
          sourceImage={sourceImage}
          error={error}
          working={working}
          onPromptChange={setPrompt}
          onStyleChange={setStyle}
          onSizeChange={setSize}
          onQualityChange={setQuality}
          onSelectFile={handleSelectFile}
          onClearSourceImage={() => setSourceImage(null)}
          onSubmit={handleSubmit}
        />
        <ImageStudioPreview
          result={result}
          prompt={prompt}
          onEditResult={handleEditResult}
        />
      </div>
    </section>
  )
}
