// Keeps text readable on and in the accent color taken from the station logo.
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
const LIGHTEST_SURFACE = [23, 32, 41]; // --surface2

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function mix(rgb, other, share) {
  return rgb.map((v, i) => Math.round(v * share + other[i] * (1 - share)));
}

// Surface filled with the accent: the gradient only moves away from the text color,
// so the plain accent is always its weakest spot.
export function accentSurface(accent) {
  return contrast(accent, BLACK) >= contrast(accent, WHITE)
    ? { text: BLACK, from: mix(accent, WHITE, 0.7), to: accent }
    : { text: WHITE, from: accent, to: mix(accent, BLACK, 0.75) };
}

// Accent used as text, icon or slider on the dark UI: lightened only as far as needed.
export function accentOnDark(accent, minimum) {
  let share = 1;
  let color = accent;
  while (contrast(color, LIGHTEST_SURFACE) < minimum && share > 0) {
    share -= 0.05;
    color = mix(accent, WHITE, share);
  }
  return color;
}
