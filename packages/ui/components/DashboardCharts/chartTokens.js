// Chart colours mirror `minimalTokens` in packages/config/src/brand/colors.js (SVG attributes and
// recharts props can't read Tailwind classes). Change colours there first, then here.
export const CHART = {
  canvas: '#F4F2E8',
  ink: '#15140F',
  ink2: '#6B6A62',
  ink3: '#A19F94',
  line: '#EFEDE3',
  hatch: '#CFCDC2',
  accent: '#F5630F',
  accentSoft: '#FFEADD',
  accentMid: '#F9A877',
  sage: '#E1EFD6',
  sageMid: '#C3DDAA',
  sageInk: '#3F6B2A',
  sand: '#F6ECD3',
  sandInk: '#8A6416',
  sky: '#E3ECFB',
  skyInk: '#3B5FA8',
  rose: '#FBE3E0',
  roseInk: '#A8392E',
  canvas2: '#EAE7DA',
  barcode: '#E3E0D4',
}

/** Categorical series order for donuts / stacked charts: orange first, then soft neutrals and tints. */
export const CHART_SERIES = [CHART.accent, CHART.accentMid, CHART.sandInk, CHART.skyInk, CHART.sageInk, CHART.hatch]

/** Shared recharts axis props: tiny muted labels, no axis lines. */
export const CHART_AXIS = {
  tick: { fill: CHART.ink3, fontSize: 11 },
  axisLine: false,
  tickLine: false,
}
