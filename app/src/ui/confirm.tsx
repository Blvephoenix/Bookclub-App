import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export type ConfirmOptions = {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  /** Styles the confirm button as destructive. */
  danger?: boolean
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<ConfirmFn | null>(null)

/**
 * In-app replacement for window.confirm. Wrap the app once in
 * <ConfirmProvider>, then `const confirm = useConfirm()` and
 * `if (!(await confirm({ title: 'Delete this?' }))) return`.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((value: boolean) => void) | null>(null)
  const dialogRef = useRef<HTMLDialogElement | null>(null)

  const confirm = useCallback<ConfirmFn>((next) => new Promise<boolean>((resolve) => {
    resolver.current?.(false)
    resolver.current = resolve
    setOptions(next)
  }), [])

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
    setOptions(null)
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (options && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    }
  }, [options])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <dialog
          ref={dialogRef}
          className="confirm-dialog"
          aria-labelledby="confirm-dialog-title"
          onCancel={(event) => { event.preventDefault(); settle(false) }}
          onClick={(event) => { if (event.target === event.currentTarget) settle(false) }}
        >
          <div className="confirm-dialog-body">
            <h2 id="confirm-dialog-title">{options.title}</h2>
            {options.message && <p>{options.message}</p>}
            <div className="confirm-dialog-actions">
              <button className="button button-outline" type="button" onClick={() => settle(false)}>{options.cancelLabel ?? 'Cancel'}</button>
              <button className={`button ${options.danger ? 'button-danger' : 'button-primary'}`} type="button" autoFocus onClick={() => settle(true)}>{options.confirmLabel ?? 'Confirm'}</button>
            </div>
          </div>
        </dialog>
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext)
  // Outside a provider (isolated tests), fall back to the browser prompt.
  return confirm ?? (async (options) => window.confirm([options.title, options.message].filter(Boolean).join('\n\n')))
}
