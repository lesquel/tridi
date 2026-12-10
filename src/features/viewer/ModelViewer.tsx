'use client'

import { useEffect, useRef } from 'react'
import type { ModelData, ViewerApi } from '@/lib/types'
import { ViewerStage } from './ViewerStage'

interface Props {
  model: ModelData
  /** The canvas fills this element (width and height 100%). */
  className?: string
  /** Default true. Stops while the visitor drags. */
  autoRotate?: boolean
  /** Called once per model, after its first frame is drawn. */
  onReady?: (api: ViewerApi) => void
}

export default function ModelViewer({ model, className, autoRotate = true, onReady }: Props) {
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

  // Rebuild the scene objects whenever the model changes.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    stage.setModel(model)
    onReadyRef.current?.(stage.api)
  }, [model])

  useEffect(() => {
    stageRef.current?.setAutoRotate(autoRotate)
  }, [autoRotate])

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', overflow: 'hidden' }}
    />
  )
}
