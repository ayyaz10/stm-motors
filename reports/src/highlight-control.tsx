type HighlightControlProps = {
  title: string
  active: boolean
  disabled?: boolean
  onToggle: () => void
}

export function HighlightControl({ title, active, disabled = false, onToggle }: HighlightControlProps) {
  const label = active ? 'Highlight' : 'Normal'
  const description = active
    ? 'Show this update without priority treatment.'
    : 'Show this update as a priority in the public report.'

  return (
    <button
      type="button"
      className={`highlight-control ${active ? 'active' : 'normal'}`}
      aria-label={`${label}: ${title}`}
      aria-pressed={active}
      title={disabled ? 'Test updates are not eligible for the public report.' : description}
      disabled={disabled}
      onClick={onToggle}
    >
      {label}
    </button>
  )
}
