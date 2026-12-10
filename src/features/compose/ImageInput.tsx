'use client'

import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react'

interface Props {
  /** JPEG data URL or null. */
  value: string | null
  onChange: (image: string | null) => void
  disabled?: boolean
}

const MAX_SIDE = 512
const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_DATA_URL_LENGTH = 380_000
const READ_ERROR = 'No se pudo leer esa imagen. Prueba con un JPG o PNG.'
const SIZE_ERROR = 'La imagen es demasiado grande.'

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void }

function decodeWithElement(file: File): Promise<Decoded> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () =>
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      })
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('decode failed'))
    }
    img.src = url
  })
}

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
    } catch {
      // Fall through to the <img> decoder.
    }
  }
  return decodeWithElement(file)
}

/** Downscales to at most MAX_SIDE on the longest side and returns a JPEG data URL. */
async function toJpegDataUrl(file: File): Promise<string> {
  const image = await decode(file)
  try {
    if (!image.width || !image.height) throw new Error('empty image')
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    // White behind transparent PNGs, since JPEG has no alpha.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image.source, 0, 0, canvas.width, canvas.height)
    let dataUrl = canvas.toDataURL('image/jpeg', 0.82)
    if (dataUrl.length > MAX_DATA_URL_LENGTH) dataUrl = canvas.toDataURL('image/jpeg', 0.6)
    if (!dataUrl.startsWith('data:image/jpeg')) throw new Error('export failed')
    return dataUrl
  } finally {
    image.release()
  }
}

export default function ImageInput({ value, onChange, disabled = false }: Props) {
  const hintId = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectFile = useCallback(
    async (file: File | null | undefined) => {
      if (disabled || !file) return
      if (!file.type.startsWith('image/')) {
        setError(READ_ERROR)
        return
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(SIZE_ERROR)
        return
      }
      try {
        const dataUrl = await toJpegDataUrl(file)
        setError(null)
        onChange(dataUrl)
      } catch {
        setError(READ_ERROR)
      }
    },
    [disabled, onChange],
  )

  // Paste an image from the clipboard anywhere on the page.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
      if (file) void selectFile(file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [selectFile])

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Reset so picking the same file again still fires a change event.
    event.target.value = ''
    void selectFile(file)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (disabled || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setDragging(false)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (disabled) return
    event.preventDefault()
    setDragging(false)
    void selectFile(event.dataTransfer.files[0])
  }

  function remove() {
    if (disabled) return
    if (fileRef.current) fileRef.current.value = ''
    setError(null)
    onChange(null)
    // The "Quitar" button unmounts; hand focus back to the add button.
    setTimeout(() => addRef.current?.focus(), 0)
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-disabled={disabled || undefined}
      className={`flex min-h-20 items-center gap-3 outline-offset-4 outline-ink ${
        dragging ? 'outline-[3px] outline-dashed' : ''
      } ${disabled ? 'opacity-60' : ''}`}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        tabIndex={-1}
        disabled={disabled}
        onChange={handleFile}
      />

      {value ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- local data URL, nothing to optimize */}
          <img
            src={value}
            alt="Foto de referencia"
            width={72}
            height={72}
            className="size-[72px] shrink-0 border-[3px] border-ink bg-paper object-cover shadow-[4px_4px_0_var(--ink)]"
          />
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pl-1">
            <p className="text-sm font-bold">Foto añadida</p>
            <button
              type="button"
              onClick={remove}
              disabled={disabled}
              className="min-h-11 border-2 border-ink bg-paper px-3 text-sm font-bold hover:bg-tone disabled:cursor-not-allowed"
            >
              Quitar
            </button>
          </div>
        </>
      ) : (
        <>
          <button
            ref={addRef}
            type="button"
            className="btn-ghost shrink-0 text-sm"
            disabled={disabled}
            aria-describedby={hintId}
            onClick={() => fileRef.current?.click()}
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinejoin="miter"
            >
              <path d="M3 7h4l2-3h6l2 3h4v13H3z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            Añadir una foto
          </button>
          <div id={hintId} className="min-w-0 text-sm">
            {error ? (
              <p role="alert" className="border-l-[6px] border-accent pl-2 font-bold text-accent">
                {error}
              </p>
            ) : (
              <p className="text-mute">
                {dragging ? 'Suelta la imagen aquí.' : 'Opcional: una foto del objeto que quieres recrear.'}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}
