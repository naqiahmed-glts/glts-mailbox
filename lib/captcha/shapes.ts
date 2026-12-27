// Shapes for the "tap the matching shape" check. Each is a polygon on a 0–100
// grid; every render rotates, scales, recolours and jitters it, so the same
// shape never produces the same SVG twice (no simple string matching for bots).

type Point = [number, number];

function regular(sides: number, radius = 38, start = -90): Point[] {
  return Array.from({ length: sides }, (_, index) => {
    const angle = ((start + (360 / sides) * index) * Math.PI) / 180;
    return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle)];
  });
}

function star(points: number, outer = 40, inner = 17): Point[] {
  return Array.from({ length: points * 2 }, (_, index) => {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = ((-90 + (180 / points) * index) * Math.PI) / 180;
    return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle)];
  });
}

export const SHAPES: Record<string, Point[]> = {
  star: star(5),
  burst: star(8, 40, 26),
  triangle: regular(3, 42),
  diamond: [[50, 10], [82, 50], [50, 90], [18, 50]],
  hexagon: regular(6),
  bolt: [[58, 8], [24, 56], [46, 56], [38, 92], [76, 40], [54, 40]],
  arrow: [[50, 10], [86, 48], [64, 48], [64, 90], [36, 90], [36, 48], [14, 48]],
  cross: [[38, 12], [62, 12], [62, 38], [88, 38], [88, 62], [62, 62], [62, 88], [38, 88], [38, 62], [12, 62], [12, 38], [38, 38]],
  house: [[50, 10], [88, 44], [76, 44], [76, 88], [24, 88], [24, 44], [12, 44]],
  bookmark: [[24, 10], [76, 10], [76, 90], [50, 68], [24, 90]],
};

export const SHAPE_NAMES = Object.keys(SHAPES);

// Brand-friendly colours with enough contrast against the light tile background.
const COLORS = ["#008f73", "#2f6fde", "#7c5cd6", "#c43d62", "#b5651d", "#0b7fa3", "#3d8b46"];

/** Render one shape as an SVG string with a random rotation, scale, colour and jitter. */
export function renderShape(name: string, random: () => number): string {
  const points = SHAPES[name];
  const angle = ((random() * 70 - 35) * Math.PI) / 180;
  const scale = 0.82 + random() * 0.2;
  const color = COLORS[Math.floor(random() * COLORS.length)];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  const d = points
    .map(([x, y], index) => {
      const dx = (x - 50) * scale;
      const dy = (y - 50) * scale;
      const jitter = () => (random() - 0.5) * 2.4;
      const px = 50 + dx * cos - dy * sin + jitter();
      const py = 50 + dx * sin + dy * cos + jitter();
      return `${index === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(" ");

  // Numbers only are interpolated, so the markup is safe to render as HTML.
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="${d} Z" fill="${color}" stroke="${color}" stroke-width="3" stroke-linejoin="round"/></svg>`;
}
