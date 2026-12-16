import type { ButtonHTMLAttributes, ReactNode } from 'react'

type LoadingButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  busy: boolean
  busyLabel: string
  children: ReactNode
}

export function LoadingButton({
  busy,
  busyLabel,
  children,
  disabled,
  ...props
}: LoadingButtonProps) {
  return (
    <button {...props} disabled={disabled || busy} aria-busy={busy}>
      {busy ? (
        <>
          <span
            className="spinner-border spinner-border-sm me-2"
            aria-hidden="true"
          />
          {busyLabel}
        </>
      ) : children}
    </button>
  )
}
