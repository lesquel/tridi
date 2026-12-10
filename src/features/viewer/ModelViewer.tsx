'use client'

import { useEffect, useRef } from 'react'
import type { Animation, ModelData, ViewerApi } from '@/lib/types'
import { ViewerStage } from './ViewerStage'

interface Props {
  model: ModelData
  /** The canvas fills this element (width and height 100%). */
  className?: string
  /** Default true. Stops while the visitor drags. */
  autoRotate?: boolean
  /** Motion preset played in a loop. Default 'ninguna'. */
  animation?: Animation
  /** Called once per model, after its first frame is drawn. */
  onReady?: (api: ViewerApi) => void
}

export default function ModelViewer({
  model,
  className,
  autoRotate = true,
  animation = 'ninguna',
  onReady,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<ViewerStage | null>(null)
  const onReadyRef = useRef(onReady)

  useEffect(() => {
    onReadyRef.current = onReady
  }, [onReady])

  // One renderer per component instance.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const stage = new ViewerStage(container)
    stageRef.current = stage
    return () => {
      stage.dispose()
      stageRef.current = null
    }
  }, [])

  // Rebuild the scene objects only when the model content changes. Depending on
  // the object identity would reset the camera on every parent re-render.
  const { parts, scene, style } = model
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    stage.setModel({ parts, scene, style })
    onReadyRef.current?.(stage.api)
  }, [parts, scene, style])

  useEffect(() => {
    stageRef.current?.setAutoRotate(autoRotate)
  }, [autoRotate])

  // Forwarded on its own so a new preset never rebuilds the scene or the camera.
  useEffect(() => {
    stageRef.current?.setAnimation(animation)
  }, [animation])

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', overflow: 'hidden' }}
    />
  )
}
