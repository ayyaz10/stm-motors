/** Pick the higher contrast of white or STM navy for text over a custom accent. */
export function readableForeground(accent: string): '#ffffff' | '#10263d' {
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(accent.trim())
  if (!match) return '#ffffff'
  const raw = match[1].length === 3 ? [...match[1]].map(char => char + char).join('') : match[1]
  const channels = [0, 2, 4].map(index => parseInt(raw.slice(index, index + 2), 16) / 255)
  const [r, g, b] = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const contrast = (foreground: number) => (Math.max(luminance, foreground) + 0.05) / (Math.min(luminance, foreground) + 0.05)
  return contrast(0.015) >= contrast(1) ? '#10263d' : '#ffffff'
}
