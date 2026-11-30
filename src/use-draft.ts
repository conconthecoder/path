import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

export function useDraft(value: string) {
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  const skipCommit = useRef(false)

  useEffect(() => {
    if (!focused.current) setDraft(value)
  }, [value])

  function onFocus() {
    focused.current = true
  }

  function onBlur(allowEmpty: boolean, onCommit: (next: string) => void) {
    if (skipCommit.current) {
      skipCommit.current = false
      focused.current = false
      return
    }
    focused.current = false
    const next = draft.replace(/\s+/g, ' ').trim()
    if (!next && !allowEmpty) {
      setDraft(value)
      return
    }
    setDraft(next)
    if (next !== value) onCommit(next)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') event.currentTarget.blur()
    if (event.key === 'Escape') {
      event.preventDefault()
      skipCommit.current = true
      setDraft(value)
      event.currentTarget.blur()
    }
  }

  return { draft, setDraft, onFocus, onBlur, onKeyDown }
}
