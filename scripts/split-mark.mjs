// Split the Path logo into four pieces of the same mark: the arrow through
// its point, the upper arc, the lower arc, and the lower stroke.
//   node scripts/split-mark.mjs
//
// The pieces are clip regions over the mark from mark-path.ts, so the drawn
// edge stays the logo the header already used. Shared borders keep a stroke
// from breaking where it crosses another.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fillEvenOdd, pathData, polygonArea, rdpClosed, traceContours } from './make-icons.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const PARTS = [
  { id: 'now', bit: 4 },
  { id: 'goals', bit: 1 },
  { id: 'graph', bit: 2 },
  { id: 'settings', bit: 8 },
]

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function ellipseDistance(x, y, cx, cy, rx, ry) {
  const radial = Math.hypot((x - cx) / rx, (y - cy) / ry)
  if (radial < 1e-6) return Math.min(rx, ry)
  return Math.hypot(x - (cx + (x - cx) / radial), y - (cy + (y - cy) / radial))
}

function parsePath(d) {
  return d
    .split('Z')
    .filter(Boolean)
    .map((part) => {
      const nums = [...part.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]))
      const points = []
      for (let i = 0; i < nums.length; i += 2) points.push([nums[i], nums[i + 1]])
      return points
    })
}

function endsOf(mask, width, height) {
  let upperLeft = null
  let lowerLeft = null
  let tip = null
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue
      if (x < 280) {
        if (!upperLeft || y < upperLeft[1]) upperLeft = [x, y]
        if (!lowerLeft || y > lowerLeft[1]) lowerLeft = [x, y]
      }
      if (!tip || x > tip[0]) tip = [x, y]
    }
  }
  return { upperLeft, lowerLeft, tip }
}

function ringEllipse(mask, width, height, upperLeft, lowerLeft, tip) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue
      const upper = distToSegment(x, y, upperLeft[0], upperLeft[1], tip[0], tip[1])
      const lower = distToSegment(x, y, lowerLeft[0], lowerLeft[1], tip[0], tip[1])
      if (Math.min(upper, lower) <= 18) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    rx: (maxX - minX) / 2,
    ry: (maxY - minY) / 2,
  }
}

function labelMask(mask, width, height) {
  const { upperLeft, lowerLeft, tip } = endsOf(mask, width, height)
  const { cx, cy, rx, ry } = ringEllipse(mask, width, height, upperLeft, lowerLeft, tip)
  const labels = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue
      const curve = ellipseDistance(x, y, cx, cy, rx, ry)
      const upper = distToSegment(x, y, upperLeft[0], upperLeft[1], tip[0], tip[1])
      const lower = distToSegment(x, y, lowerLeft[0], lowerLeft[1], tip[0], tip[1])
      const scores = [
        [1, curve + (y > cy + 8 ? 80 : 0)],
        [2, curve + (y < cy - 8 ? 80 : 0)],
        [4, upper],
        [8, lower],
      ]
      let best = Infinity
      for (const [, score] of scores) if (score < best) best = score
      let bits = 0
      for (const [bit, score] of scores) if (score <= best + 8) bits |= bit
      labels[y * width + x] = bits
    }
  }
  return labels
}

function dilate(mask, width, height, radius) {
  const out = new Uint8Array(width * height)
  const r2 = radius * radius
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue
      const y0 = Math.max(0, y - radius)
      const y1 = Math.min(height - 1, y + radius)
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(width - 1, x + radius)
      for (let ny = y0; ny <= y1; ny += 1) {
        for (let nx = x0; nx <= x1; nx += 1) {
          if ((nx - x) ** 2 + (ny - y) ** 2 <= r2) out[ny * width + nx] = 1
        }
      }
    }
  }
  return out
}

function contoursFor(mask, width, height) {
  return traceContours(mask, width, height)
    .map((points) => ({ points, area: polygonArea(points) }))
    .filter((contour) => Math.abs(contour.area) > 40)
    .sort((a, b) => Math.abs(b.area) - Math.abs(a.area))
    .map((contour) => rdpClosed(contour.points, 1.6))
}

const markSource = readFileSync(join(root, 'src/components/mark-path.ts'), 'utf8')
const markPath = markSource.match(/markPath = "([^"]+)"/)?.[1]
if (!markPath) throw new Error('Could not read markPath')
const contours = parsePath(markPath)
let minX = Infinity
let minY = Infinity
let maxX = -Infinity
let maxY = -Infinity
for (const points of contours) {
  for (const [x, y] of points) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
}
const pad = 8
const width = Math.ceil(maxX + pad)
const height = Math.ceil(maxY + pad)
const mask = fillEvenOdd(contours, width, height)
const labels = labelMask(mask, width, height)

const parts = PARTS.map((part) => {
  const partMask = new Uint8Array(width * height)
  for (let i = 0; i < labels.length; i += 1) if (labels[i] & part.bit) partMask[i] = 1
  const clipMask = dilate(partMask, width, height, 3)
  const clipContours = contoursFor(clipMask, width, height)
  const covered = fillEvenOdd(clipContours, width, height)
  let hit = 0
  let miss = 0
  for (let i = 0; i < partMask.length; i += 1) {
    if (!partMask[i]) continue
    if (covered[i]) hit += 1
    else miss += 1
  }
  if (hit / (hit + miss) < 0.995) throw new Error(`${part.id} clip misses the logo piece`)
  return { id: part.id, d: pathData(clipContours) }
})

const moduleText = `// Generated by scripts/split-mark.mjs from the Path mark. Do not edit.
import type { HeaderPlace } from '../modes.ts'

/** Clip regions over the ellipse-and-arrow mark, one piece per header mode. */
export const markParts: { id: HeaderPlace; d: string }[] = [
${parts.map((part) => `  { id: '${part.id}', d: ${JSON.stringify(part.d)} },`).join('\n')}
]
`
writeFileSync(join(root, 'src/components/mark-parts.ts'), moduleText)

let uncovered = 0
let markCount = 0
const union = new Uint8Array(width * height)
for (const part of parts) {
  const filled = fillEvenOdd(parsePath(part.d), width, height)
  for (let i = 0; i < union.length; i += 1) if (filled[i]) union[i] = 1
}
for (let i = 0; i < mask.length; i += 1) {
  if (!mask[i]) continue
  markCount += 1
  if (!union[i]) uncovered += 1
}
if (uncovered > 0) throw new Error(`${uncovered} logo pixels are not in any clip`)
console.log(`mark clips cover ${markCount} px, paths ${parts.map((part) => part.d.length).join('/')}`)
