'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

const timers = new WeakMap()

/** Turn on staggered arrival for an element's children (see packages/config/motion.js), then switch it off again. */
export function beginEntering(el, ms = 800) {
  if (!el) return
  clearTimeout(timers.get(el))
  el.setAttribute('data-entering', '')
  timers.set(el, setTimeout(() => el.removeAttribute('data-entering'), ms))
}

/** The app outline was just on screen: show the page at once instead of fading it in from nothing. */
export function beginHandover(el, ms = 450) {
  if (!el) return
  el.setAttribute('data-handover', '')
  setTimeout(() => el.removeAttribute('data-handover'), ms)
}

/** Staggers a list's rows when it first gets items. Later rows (paging, filtering) just appear, without waiting. */
export function useRowEntrance(hasRows) {
  const ref = useRef(null)
  useIsomorphicLayoutEffect(() => {
    if (hasRows) beginEntering(ref.current)
  }, [hasRows])
  return ref
}

/** When a skeleton leaves, the page blocks that replace it arrive one after another. */
export function useRevealAfter() {
  const ref = useRef(null)
  useIsomorphicLayoutEffect(() => {
    const stage = ref.current?.closest('[data-stage]')
    return () => beginEntering(stage)
  }, [])
  return ref
}

/**
 * Keeps a dialog mounted for its short leave animation.
 * `leaving` is true only during that time; anything closed by unmounting its parent simply disappears.
 */
export function usePresence(open, ms = 130) {
  const [shown, setShown] = useState(open)
  useIsomorphicLayoutEffect(() => {
    if (open) {
      setShown(true)
      return undefined
    }
    const t = setTimeout(() => setShown(false), ms)
    return () => clearTimeout(t)
  }, [open, ms])
  return { mounted: open || shown, leaving: !open && shown }
}

/**
 * A pill that slides behind the active tab. Spread `trackRef` on a `relative` track, mark the active
 * child with data-active="true", and render `<SlidingPill>` first inside the track.
 * `ready` is false until it has been measured, so the active tab can paint its own background until then.
 */
export function useSlidingPill(activeKey, enabled = true) {
  const trackRef = useRef(null)
  const [box, setBox] = useState(null)
  const [animate, setAnimate] = useState(false)

  useIsomorphicLayoutEffect(() => {
    const track = trackRef.current
    if (!track || !enabled) {
      setBox(null)
      return undefined
    }
    const measure = () => {
      const el = track.querySelector('[data-active="true"]')
      const next = el?.offsetWidth
        ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }
        : null
      setBox((prev) =>
        prev && next && ['left', 'top', 'width', 'height'].every((k) => prev[k] === next[k]) ? prev : next
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(track)
    Array.from(track.children).forEach((c) => ro.observe(c))
    return () => ro.disconnect()
  }, [activeKey, enabled])

  // The first position is a placement, not a move.
  useEffect(() => {
    if (!box || animate) return undefined
    const id = requestAnimationFrame(() => setAnimate(true))
    return () => cancelAnimationFrame(id)
  }, [box, animate])

  return { trackRef, box, animate, ready: Boolean(box) }
}
