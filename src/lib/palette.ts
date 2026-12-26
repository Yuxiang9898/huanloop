export const forestPalette = {
  pine: '#1b4332',
  deepPine: '#16382b',
  fern: '#3a7d5c',
  moss: '#6d9478',
  sprout: '#b7df94',
  sage: '#b0cbb8',
  amber: '#c98b2c',
  bark: '#7d573d',
  stone: '#54685d',
  mist: '#e3ebe0',
  paper: '#f8f8f2',
  grid: 'rgba(22, 56, 43, 0.09)',
  tooltipBg: '#16382b',
  tooltipFg: '#f0f0e6',
  tooltipLabel: '#b7df94',
} as const

export const categoryPalette = [
  '#16382b',
  '#3a7d5c',
  '#6d9478',
  '#a8d5b5',
  '#b0cbb8',
  '#c98b2c',
  '#7d573d',
  '#54685d',
]

export const chartTooltipStyle = {
  background: forestPalette.tooltipBg,
  border: '1px solid rgba(183, 223, 148, 0.28)',
  borderRadius: '10px',
  color: forestPalette.tooltipFg,
  fontSize: '12px',
} as const
