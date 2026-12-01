import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync } from 'node:fs'

function chunk(type, data) {
  const typeBuf = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0)
  return Buffer.concat([length, typeBuf, data, crc])
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = pixel(x, y, size)
      const i = row + 1 + x * 4
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
      raw[i + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function cover(distance) {
  const edge = 1.05
  if (distance <= -edge) return 1
  if (distance >= edge) return 0
  const t = (distance + edge) / (2 * edge)
  const smooth = t * t * (3 - 2 * t)
  return 1 - smooth
}

function distToSegment(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0
  const dy = y1 - y0
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2))
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy))
}

// A start, a path, and a destination. Sized so the mark still reads when a
// phone shows the 180px icon at about 60pt — a hairline bar does not.
function pathIcon(size, inset) {
  const y = size / 2
  const startR = size * 0.05
  const goalR = size * 0.125
  const stroke = size * 0.078
  const x0 = size * inset + startR
  const x1 = size * (1 - inset) - goalR
  return png(size, (x, py) => {
    const px = x + 0.5
    const yy = py + 0.5
    const start = Math.hypot(px - x0, yy - y) - startR
    const goal = Math.hypot(px - x1, yy - y) - goalR
    const line = distToSegment(px, yy, x0, y, x1, y) - stroke / 2
    const white = cover(Math.min(start, goal, line))
    const value = Math.round(255 * white)
    return [value, value, value, 255]
  })
}

writeFileSync('public/icon-192.png', pathIcon(192, 0.16))
writeFileSync('public/icon-512.png', pathIcon(512, 0.16))
writeFileSync('public/icon-512-maskable.png', pathIcon(512, 0.24))
writeFileSync('public/apple-touch-icon.png', pathIcon(180, 0.16))
