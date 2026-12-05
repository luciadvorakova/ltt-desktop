/** Small inline error message (send failures etc.). */
export function ErrorNote({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        margin: '6px 14px', padding: '6px 10px', borderRadius: 8,
        fontSize: 10, lineHeight: 1.4,
        background: 'rgba(220,100,100,0.12)',
        border: '1px solid rgba(220,100,100,0.35)',
        color: 'rgba(240,130,130,0.95)',
        flexShrink: 0,
      }}
    >
      <span style={{ flex: 1 }}>{message}</span>
      {onDismiss && (
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 12, padding: 0, lineHeight: 1, fontFamily: 'inherit' }}
        >
          ✕
        </button>
      )}
    </div>
  )
}
