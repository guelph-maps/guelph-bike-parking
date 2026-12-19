const EPSILON = 1e-10;
const cross = ([ax, ay], [bx, by]) => ax * by - ay * bx;
const minus = ([ax, ay], [bx, by]) => [ax - bx, ay - by];
const same = ([ax, ay], [bx, by]) => ax === bx && ay === by;
const round = (point) => point.map((value) => +value.toFixed(6));

export function isPosition(point) {
  return Array.isArray(point) && point.length === 2 &&
    Number.isFinite(point[0]) && Math.abs(point[0]) <= 180 &&
    Number.isFinite(point[1]) && Math.abs(point[1]) <= 90;
}

function bounds(points) {
  return points.reduce(([w, s, e, n], [x, y]) => [
    Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y),
  ], [Infinity, Infinity, -Infinity, -Infinity]);
}

function ringLocation(point, edges) {
  const [x, y] = point;
  let inside = false;
  for (const { a, b, box: [w, s, e, n] } of edges) {
    if (x >= w && x <= e && y >= s && y <= n &&
        Math.abs(cross(minus(b, a), minus(point, a))) < Number.EPSILON) return 'edge';
    if ((a[1] > y) !== (b[1] > y) &&
        x < a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

export function cityBoundary(geometry) {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
    : geometry?.type === 'MultiPolygon' ? geometry.coordinates : null;
  if (!Array.isArray(polygons) || !polygons.length || polygons.some((rings) =>
    !Array.isArray(rings) || !rings.length || rings.some((ring) =>
      !Array.isArray(ring) || ring.length < 4 || !ring.every(isPosition) ||
      !same(ring[0], ring.at(-1))))) throw new Error('Invalid Guelph boundary polygon');

  const rings = polygons.map((polygon) => polygon.map((ring) =>
    ring.slice(1).flatMap((b, i) => {
      const a = ring[i];
      return same(a, b) ? [] : [{ a, b, box: bounds([a, b]) }];
    })));
  const edges = rings.flat(2);
  const contains = (point) => rings.some(([outer, ...holes]) =>
    ringLocation(point, outer) !== 'outside' &&
    holes.every((hole) => ringLocation(point, hole) !== 'inside'));

  function clipLine(points) {
    const lines = [];
    let line;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (same(a, b)) continue;
      const d = minus(b, a);
      const [w, s, e, n] = bounds([a, b]);
      const cuts = [0, 1];
      for (const { a: c, b: f, box } of edges) {
        if (box[2] < w || box[0] > e || box[3] < s || box[1] > n) continue;
        const v = minus(f, c), offset = minus(c, a);
        const determinant = cross(d, v);
        if (Math.abs(determinant) < Number.EPSILON) {
          if (Math.abs(cross(offset, d)) < Number.EPSILON) {
            const axis = Math.abs(d[0]) > Math.abs(d[1]) ? 0 : 1;
            for (const p of [c, f]) {
              const t = (p[axis] - a[axis]) / d[axis];
              if (t > 0 && t < 1) cuts.push(t);
            }
          }
          continue;
        }
        const t = cross(offset, v) / determinant, u = cross(offset, d) / determinant;
        if (t > 0 && t < 1 && u >= -EPSILON && u <= 1 + EPSILON) cuts.push(t);
      }
      cuts.sort((x, y) => x - y);
      const at = (t) => [a[0] + d[0] * t, a[1] + d[1] * t];
      for (let j = 1; j < cuts.length; j++) {
        const start = cuts[j - 1], end = cuts[j];
        if (end - start < EPSILON) continue;
        if (!contains(at((start + end) / 2))) {
          line = undefined;
          continue;
        }
        const from = round(at(start)), to = round(at(end));
        if (same(from, to)) continue;
        if (line && same(line.at(-1), from)) line.push(to);
        else lines.push(line = [from, to]);
      }
    }
    if (!lines.length) return null;
    return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] }
      : { type: 'MultiLineString', coordinates: lines };
  }

  return { bounds: bounds(polygons.flat(2)), contains, clipLine };
}
