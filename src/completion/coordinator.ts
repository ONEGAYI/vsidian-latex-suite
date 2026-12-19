import type { EditorView } from '@codemirror/view'

type PreviewOwner = { signal: AbortSignal; epoch: number }

export function createCoordinator(refresh: (view: EditorView) => void,
  schedule: (task: () => void) => void = requestAnimationFrame) {
  const owners = new WeakMap<EditorView, PreviewOwner>()
  let epoch = 0
  return {
    active: (view: EditorView) => owners.has(view),
    claim(view: EditorView, signal: AbortSignal) {
      if (signal.aborted || owners.get(view)?.signal === signal) return
      const token = ++epoch
      owners.set(view, { signal, epoch: token })
      refresh(view)
      signal.addEventListener('abort', () => schedule(() => {
        if (owners.get(view)?.epoch !== token) return
        owners.delete(view)
        refresh(view)
      }), { once: true })
    },
  }
}
