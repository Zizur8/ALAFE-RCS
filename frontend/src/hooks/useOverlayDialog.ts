import { useCallback, useLayoutEffect, useRef } from 'react'

type Layer = { dialog: HTMLElement; trigger: HTMLElement | null; close: () => void }
const layers: Layer[] = []
const blocked = new Set<HTMLElement>()
let observer: MutationObserver | undefined
let originalOverflow = ''
const top = () => layers[layers.length - 1]

function isolateTop() {
  for (const element of blocked) element.inert = false
  blocked.clear()
  // Keep the backdrop operable while isolating every branch outside this layer.
  const dialog = top()?.dialog
  if (!dialog) return
  let branch = dialog.closest<HTMLElement>('[data-overlay-backdrop]') ?? dialog
  while (branch.parentElement) {
    for (const sibling of branch.parentElement.children) {
      if (sibling instanceof HTMLElement && sibling !== branch && !sibling.inert &&
          !(dialog.classList.contains('agenda-sidebar') && sibling.classList.contains('agenda-backdrop'))) {
        sibling.inert = true
        blocked.add(sibling)
      }
    }
    if (branch.parentElement === document.body) break
    branch = branch.parentElement
  }
}

function handleKey(event: KeyboardEvent) {
  const layer = top()
  if (!layer || event.defaultPrevented || event.isComposing) return
  if (event.key === 'Escape') {
    event.preventDefault()
    layer.close()
  }
  if (event.key !== 'Tab') return
  const items = Array.from(layer.dialog.querySelectorAll<HTMLElement>(
    'button, a[href], input, select, textarea, summary, [tabindex]',
  )).filter(item => item.tabIndex >= 0 && !item.matches(':disabled') && item.getClientRects().length && !item.closest('[inert]'))
  const focus = document.activeElement
  if (!items.length || !items.includes(focus as HTMLElement) ||
      (event.shiftKey ? focus === items[0] : focus === items[items.length - 1])) {
    event.preventDefault()
    const next = event.shiftKey ? items.at(-1) : items[0]
    next?.focus()
  }
}

function fitViewport() {
  const dialog = top()?.dialog
  const backdrop = dialog?.closest<HTMLElement>('[data-overlay-backdrop]')
  if (!backdrop) return
  const viewport = window.visualViewport
  backdrop.toggleAttribute('data-short-viewport', (viewport?.height ?? window.innerHeight) < 380 &&
    matchMedia('(max-width: 1023px), (pointer: coarse)').matches)
  if (viewport && viewport.scale === 1 && viewport.height < window.innerHeight - 1) {
    backdrop.dataset.keyboardVisible = ''
    backdrop.style.top = viewport.offsetTop + 'px'
    backdrop.style.height = viewport.height + 'px'
  } else {
    delete backdrop.dataset.keyboardVisible
    backdrop.style.removeProperty('top')
    backdrop.style.removeProperty('height')
  }
  revealField()
}

function revealField() {
  const field = document.activeElement
  if (field instanceof HTMLElement && top()?.dialog.contains(field) && field.matches('input, select, textarea')) {
    field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }
}

export function useOverlayDialog(onClose: () => void, opener?: { current: HTMLElement | null }) {
  const close = useRef(onClose)
  useLayoutEffect(() => { close.current = onClose })
  return useCallback((dialog: HTMLElement | null) => {
    if (!dialog) return
    const layer = { dialog, trigger: opener?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null), close: () => close.current() }
    if (!layers.length) {
      observer = new MutationObserver(() => isolateTop())
      observer.observe(document.body, { childList: true, subtree: true })
      originalOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      document.addEventListener('keydown', handleKey)
      document.addEventListener('focusin', revealField)
      window.visualViewport?.addEventListener('resize', fitViewport)
      window.visualViewport?.addEventListener('scroll', fitViewport)
    }
    layers.push(layer)
    isolateTop()
    const initialTarget = matchMedia('(max-width: 1023px), (pointer: coarse)').matches
      ? dialog : dialog.querySelector<HTMLElement>('[data-desktop-autofocus]') ?? dialog
    initialTarget.focus({ preventScroll: true })
    fitViewport()
    return () => {
      const wasTop = top() === layer
      layers.splice(layers.indexOf(layer), 1)
      isolateTop()
      if (!layers.length) {
        observer?.disconnect()
        document.body.style.overflow = originalOverflow
        document.removeEventListener('keydown', handleKey)
        document.removeEventListener('focusin', revealField)
        window.visualViewport?.removeEventListener('resize', fitViewport)
        window.visualViewport?.removeEventListener('scroll', fitViewport)
      }
      if (wasTop) {
        // A refreshed list can replace the invoking button with its keyed equivalent.
        const invoker = layer.trigger?.isConnected ? layer.trigger : document.getElementById(layer.trigger?.id ?? '')
        const target = invoker && !invoker.closest('[inert]') ? invoker : top()?.dialog
        target?.focus({ preventScroll: true })
        fitViewport()
      }
    }
  }, [opener])
}
