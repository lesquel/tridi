'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { myLikes, setLike } from '@/lib/api'
import { requestLogin } from '@/lib/supabase'

const ERROR_MS = 4000

/**
 * Likes of the current visitor. `toggle` flips the like optimistically and
 * rolls back (set and count) when the request fails or needs an account.
 */
export function useLikes() {
  const [liked, setLiked] = useState<Set<string>>(() => new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const likedRef = useRef(liked)
  const busy = useRef(new Set<string>())
  // Ids toggled before the initial load finished.
  const touched = useRef(new Set<string>())
  const loaded = useRef(false)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useEffect(() => {
    likedRef.current = liked
  }, [liked])

  useEffect(() => {
    let alive = true
    const pendingTimers = timers.current
    myLikes()
      .then((ids) => {
        if (!alive) return
        // Merge: ids the visitor toggled while this was loading keep their
        // current state instead of being overwritten by the stale answer.
        setLiked((prev) => {
          const merged = new Set(ids)
          touched.current.forEach((id) => {
            if (prev.has(id)) merged.add(id)
            else merged.delete(id)
          })
          return merged
        })
        loaded.current = true
        touched.current.clear()
      })
      .catch(() => {})
    return () => {
      alive = false
      pendingTimers.forEach(clearTimeout)
    }
  }, [])

  const toggle = useCallback(async (id: string, applyDelta: (delta: number) => void) => {
    if (busy.current.has(id)) return
    busy.current.add(id)
    if (!loaded.current) touched.current.add(id)
    const next = !likedRef.current.has(id)
    const write = (value: boolean) =>
      setLiked((prev) => {
        const copy = new Set(prev)
        if (value) copy.add(id)
        else copy.delete(id)
        return copy
      })

    write(next)
    applyDelta(next ? 1 : -1)
    setErrors((prev) => {
      if (!(id in prev)) return prev
      const copy = { ...prev }
      delete copy[id]
      return copy
    })

    let message: string | null = null
    try {
      const res = await setLike(id, next)
      if (!res.ok) {
        message = res.needsAccount ? 'Crea una cuenta para votar.' : res.error
        // Voting needs an account: open the header's sign-in dialog.
        if (res.needsAccount) requestLogin()
      }
    } catch {
      message = 'No se pudo guardar tu voto.'
    }

    if (message) {
      write(!next)
      applyDelta(next ? -1 : 1)
      const text = message
      setErrors((prev) => ({ ...prev, [id]: text }))
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        setErrors((prev) => {
          const copy = { ...prev }
          delete copy[id]
          return copy
        })
      }, ERROR_MS)
      timers.current.add(timer)
    }
    busy.current.delete(id)
  }, [])

  return { liked, errors, toggle }
}
