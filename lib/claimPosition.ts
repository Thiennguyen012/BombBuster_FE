export type Rect = { left: number; top: number; width: number; height: number };

export function positionClaim(
  target: Rect,
  panel: { width: number; height: number },
  stands: Rect[],
  canvas: { width: number; height: number },
) {
  const gap = 12;
  const clamp = (value: number, max: number) =>
    Math.max(gap, Math.min(value, Math.max(gap, max - gap)));
  const xs = [
    target.left + target.width / 2 - panel.width / 2,
    target.left - panel.width - gap,
    target.left + target.width + gap,
  ];
  const ys = [
    target.top + target.height / 2 - panel.height / 2,
    target.top - panel.height - gap,
    target.top + target.height + gap,
  ];
  for (const stand of stands) {
    xs.push(stand.left - panel.width - gap, stand.left + stand.width + gap);
    ys.push(stand.top - panel.height - gap, stand.top + stand.height + gap);
  }
  const candidates = xs.flatMap((x) =>
    ys.map((y) => ({
      left: clamp(x, canvas.width - panel.width),
      top: clamp(y, canvas.height - panel.height),
    })),
  );
  const overlaps = (p: { left: number; top: number }, r: Rect) =>
    p.left < r.left + r.width + gap &&
    p.left + panel.width + gap > r.left &&
    p.top < r.top + r.height + gap &&
    p.top + panel.height + gap > r.top;
  const distance = (p: { left: number; top: number }) => {
    const dx = Math.max(
      p.left - (target.left + target.width),
      target.left - (p.left + panel.width),
      0,
    );
    const dy = Math.max(
      p.top - (target.top + target.height),
      target.top - (p.top + panel.height),
      0,
    );
    return dx * dx + dy * dy;
  };
  const clear = candidates.filter((candidate) =>
    stands.every((stand) => !overlaps(candidate, stand)),
  );
  return (clear.length ? clear : candidates).sort(
    (a, b) => distance(a) - distance(b),
  )[0];
}
