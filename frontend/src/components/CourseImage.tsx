import { cx } from './ui';

/** A deterministic geometric pattern per course, standing in for a course image (as Moodle does when none is set). */
export function CourseImage({ seed, className }: { seed: number | string; className?: string }) {
  const n = typeof seed === 'number' ? seed : [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = mulberry(n + 1);
  const hue = Math.floor(rnd() * 360);
  const base = `hsl(${hue} 55% 46%)`;
  const shapes = Array.from({ length: 14 }, (_, i) => {
    const x = (i % 7) * 50 + 25;
    const y = Math.floor(i / 7) * 50 + 25;
    const light = 38 + Math.floor(rnd() * 30);
    const fill = `hsl(${(hue + Math.floor(rnd() * 40) - 20 + 360) % 360} 55% ${light}%)`;
    const kind = Math.floor(rnd() * 3);
    if (kind === 0) return <circle key={i} cx={x} cy={y} r={14 + rnd() * 12} fill={fill} />;
    if (kind === 1) return <rect key={i} x={x - 25} y={y - 25} width="50" height="50" fill={fill} />;
    const flip = rnd() > 0.5;
    return <path key={i} d={flip ? `M${x - 25} ${y + 25}L${x + 25} ${y - 25}L${x + 25} ${y + 25}Z` : `M${x - 25} ${y - 25}L${x + 25} ${y - 25}L${x - 25} ${y + 25}Z`} fill={fill} />;
  });
  return (
    <svg viewBox="0 0 350 100" preserveAspectRatio="xMidYMid slice" className={cx('block w-full', className)} aria-hidden="true">
      <rect width="350" height="100" fill={base} />
      {shapes}
    </svg>
  );
}

function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
