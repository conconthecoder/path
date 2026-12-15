// Rebuild Path icons from the source logo.
//   node scripts/make-icons.mjs
//
// assets/path-logo.png is the mark (silver ellipse and arrow on black).
// Raster icons keep that frame: black field, mark centered, padding intact.
// The maskable icon uses the same frame, which already sits inside the
// center 80% safe zone. Small sizes lift the thin strokes so they survive
// downscaling. The in-app mark and favicon are an SVG trace of the same file.

import { inflateSync, deflateSync, crc32 } from 'node:zlib'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const logoPath = join(root, 'assets/path-logo.png')

// Bump when installed PWAs should fetch new icon URLs.
const iconVersion = 2

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

function decodePng(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  if (!buf.subarray(0, 8).equals(sig)) throw new Error('Not a PNG')
  let offset = 8
  let width = 0
  let height = 0
  let colorType = 0
  const idats = []
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.toString('ascii', offset + 4, offset + 8)
    const data = buf.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      if (data[8] !== 8 || data[10] !== 0 || data[11] !== 0 || data[12] !== 0) {
        throw new Error('Unsupported PNG header')
      }
      colorType = data[9]
      if (colorType !== 2 && colorType !== 6) throw new Error('Unsupported PNG color type')
    } else if (type === 'IDAT') {
      idats.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  const bpp = colorType === 6 ? 4 : 3
  const stride = width * bpp
  const raw = inflateSync(Buffer.concat(idats))
  const out = Buffer.alloc(stride * height)
  let src = 0
  let prev = Buffer.alloc(stride)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src]
    src += 1
    const row = Buffer.alloc(stride)
    for (let i = 0; i < stride; i += 1) {
      const value = raw[src]
      src += 1
      const left = i >= bpp ? row[i - bpp] : 0
      const up = prev[i]
      const ul = i >= bpp ? prev[i - bpp] : 0
      let next = value
      if (filter === 1) next = (value + left) & 255
      else if (filter === 2) next = (value + up) & 255
      else if (filter === 3) next = (value + ((left + up) >> 1)) & 255
      else if (filter === 4) next = (value + paeth(left, up, ul)) & 255
      else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}`)
      row[i] = next
    }
    row.copy(out, y * stride)
    prev = row
  }
  return { width, height, bpp, data: out }
}

function grayOf(png) {
  const gray = new Float32Array(png.width * png.height)
  for (let i = 0, p = 0; i < gray.length; i += 1, p += png.bpp) {
    gray[i] = Math.max(png.data[p], png.data[p + 1], png.data[p + 2])
  }
  return gray
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0)
  return Buffer.concat([length, typeBuf, data, crc])
}

function encodePng(size, gray) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x += 1) {
      const value = Math.max(0, Math.min(255, Math.round(gray[y * size + x])))
      const i = row + 1 + x * 4
      raw[i] = value
      raw[i + 1] = value
      raw[i + 2] = value
      raw[i + 3] = 255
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
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Area-average the full logo frame onto a square icon, then lift midtones
// (gamma < 1) so hairline strokes stay visible at that size.
function iconFromLogo(gray, width, height, size, gamma) {
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    const y0 = (y * height) / size
    const y1 = ((y + 1) * height) / size
    const iy0 = Math.floor(y0)
    const iy1 = Math.min(height - 1, Math.ceil(y1) - 1)
    for (let x = 0; x < size; x += 1) {
      const x0 = (x * width) / size
      const x1 = ((x + 1) * width) / size
      const ix0 = Math.floor(x0)
      const ix1 = Math.min(width - 1, Math.ceil(x1) - 1)
      let sum = 0
      let cover = 0
      for (let iy = iy0; iy <= iy1; iy += 1) {
        const wy = Math.min(iy + 1, y1) - Math.max(iy, y0)
        const row = iy * width
        for (let ix = ix0; ix <= ix1; ix += 1) {
          const wx = Math.min(ix + 1, x1) - Math.max(ix, x0)
          const weight = wx * wy
          sum += gray[row + ix] * weight
          cover += weight
        }
      }
      let value = cover > 0 ? sum / cover / 255 : 0
      if (gamma !== 1) value = value <= 0 ? 0 : value >= 1 ? 1 : value ** gamma
      out[y * size + x] = value * 255
    }
  }
  return out
}

function edgeKey(x, y, dir) {
  return `${x},${y},${dir}`
}

function parseEdge(key) {
  const [x, y, dir] = key.split(',').map(Number)
  return [x, y, dir]
}

// Clockwise pixel-edge contours, interior on the right. At a junction, take
// the sharpest right turn so each region stays its own loop.
function traceContours(mask, width, height) {
  const outgoing = new Map()
  function add(x, y, dir) {
    const key = `${x},${y}`
    const list = outgoing.get(key)
    if (list) list.push(dir)
    else outgoing.set(key, [dir])
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue
      const north = y === 0 || !mask[(y - 1) * width + x]
      const south = y === height - 1 || !mask[(y + 1) * width + x]
      const west = x === 0 || !mask[y * width + x - 1]
      const east = x === width - 1 || !mask[y * width + x + 1]
      if (north) add(x, y, 0)
      if (east) add(x + 1, y, 1)
      if (south) add(x + 1, y + 1, 2)
      if (west) add(x, y + 1, 3)
    }
  }
  const unused = new Set()
  for (const [key, dirs] of outgoing) {
    for (const dir of dirs) unused.add(`${key},${dir}`)
  }
  const contours = []
  for (const start of unused) {
    if (!unused.has(start)) continue
    const path = []
    let key = start
    let guard = 0
    const limit = unused.size + 2
    while (unused.has(key) && guard < limit) {
      guard += 1
      unused.delete(key)
      const [x, y, dir] = parseEdge(key)
      path.push([x, y])
      const nx = x + DIRS[dir][0]
      const ny = y + DIRS[dir][1]
      const options = outgoing.get(`${nx},${ny}`) || []
      let best = null
      let bestTurn = 5
      for (const nextDir of options) {
        const nextKey = edgeKey(nx, ny, nextDir)
        if (!unused.has(nextKey) && nextKey !== start) continue
        // 1 right, 0 straight, 3 left, 2 reverse
        const turn = (nextDir - dir + 4) % 4
        const rank = turn === 1 ? 0 : turn === 0 ? 1 : turn === 3 ? 2 : 3
        if (rank < bestTurn) {
          bestTurn = rank
          best = nextKey
        }
      }
      if (!best) break
      key = best
      if (key === start) break
    }
    if (path.length >= 4) contours.push(path)
  }
  if (unused.size) throw new Error(`Contour trace left ${unused.size} edges unused`)
  return contours
}

function polygonArea(points) {
  let area = 0
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length]
    area += points[i][0] * next[1] - next[0] * points[i][1]
  }
  return area / 2
}

function rdp(points, epsilon) {
  if (points.length < 3) return points.slice()
  const start = points[0]
  const end = points[points.length - 1]
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const length = Math.hypot(dx, dy)
  let max = 0
  let index = 0
  for (let i = 1; i < points.length - 1; i += 1) {
    const distance =
      length === 0
        ? Math.hypot(points[i][0] - start[0], points[i][1] - start[1])
        : Math.abs((points[i][0] - start[0]) * dy - (points[i][1] - start[1]) * dx) / length
    if (distance > max) {
      max = distance
      index = i
    }
  }
  if (max > epsilon) {
    const left = rdp(points.slice(0, index + 1), epsilon)
    const right = rdp(points.slice(index), epsilon)
    return left.slice(0, -1).concat(right)
  }
  return [start, end]
}

function rdpClosed(points, epsilon) {
  if (points.length < 4) return points.slice()
  let far = 1
  let best = -1
  for (let i = 1; i < points.length; i += 1) {
    const d = (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2
    if (d > best) {
      best = d
      far = i
    }
  }
  const left = rdp(points.slice(0, far + 1), epsilon)
  const right = rdp(points.slice(far).concat([points[0]]), epsilon)
  return left.slice(0, -1).concat(right.slice(0, -1))
}

function fillEvenOdd(contours, width, height) {
  const mask = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const scan = y + 0.5
    const hits = []
    for (const points of contours) {
      for (let i = 0; i < points.length; i += 1) {
        const [x1, y1] = points[i]
        const [x2, y2] = points[(i + 1) % points.length]
        if ((y1 <= scan && y2 > scan) || (y2 <= scan && y1 > scan)) {
          hits.push(x1 + ((scan - y1) * (x2 - x1)) / (y2 - y1))
        }
      }
    }
    hits.sort((a, b) => a - b)
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const from = Math.max(0, Math.ceil(hits[i] - 1e-6))
      const to = Math.min(width, Math.floor(hits[i + 1] + 1e-6))
      for (let x = from; x < to; x += 1) mask[y * width + x] = 1
    }
  }
  return mask
}

function iou(a, b) {
  let inter = 0
  let union = 0
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] || b[i]) union += 1
    if (a[i] && b[i]) inter += 1
  }
  return union === 0 ? 1 : inter / union
}

function selfTest() {
  const width = 10
  const height = 10
  const mask = new Uint8Array(width * height)
  for (let y = 2; y <= 6; y += 1) {
    for (let x = 2; x <= 6; x += 1) mask[y * width + x] = 1
  }
  const square = traceContours(mask, width, height).filter((path) => Math.abs(polygonArea(path)) > 0.5)
  if (square.length !== 1) throw new Error(`expected 1 square contour, got ${square.length}`)
  if (iou(mask, fillEvenOdd(square, width, height)) < 0.99) throw new Error('square fill drifted')
  for (let y = 4; y <= 4; y += 1) {
    for (let x = 4; x <= 4; x += 1) mask[y * width + x] = 0
  }
  const holed = traceContours(mask, width, height).filter((path) => Math.abs(polygonArea(path)) > 0.5)
  if (holed.length !== 2) throw new Error(`expected 2 ring contours, got ${holed.length}`)
  if (iou(mask, fillEvenOdd(holed, width, height)) < 0.99) throw new Error('ring fill drifted')
}

function pathData(contours) {
  return contours
    .map((points) => {
      const rounded = points.map(([x, y]) => [Number(x.toFixed(1)), Number(y.toFixed(1))])
      const cleaned = []
      for (const point of rounded) {
        const prev = cleaned[cleaned.length - 1]
        if (!prev || prev[0] !== point[0] || prev[1] !== point[1]) cleaned.push(point)
      }
      if (cleaned.length > 1) {
        const first = cleaned[0]
        const last = cleaned[cleaned.length - 1]
        if (first[0] === last[0] && first[1] === last[1]) cleaned.pop()
      }
      const [x, y] = cleaned[0]
      let data = `M${x} ${y}`
      for (let i = 1; i < cleaned.length; i += 1) data += `L${cleaned[i][0]} ${cleaned[i][1]}`
      return `${data}Z`
    })
    .join('')
}

function squareViewBox(contours, padRatio) {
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
  const span = Math.max(maxX - minX, maxY - minY)
  const pad = span * padRatio
  const side = span + pad * 2
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const x = cx - side / 2
  const y = cy - side / 2
  return `${x.toFixed(1)} ${y.toFixed(1)} ${side.toFixed(1)} ${side.toFixed(1)}`
}

export { decodePng, grayOf, traceContours, polygonArea, rdpClosed, fillEvenOdd, iou, pathData }

selfTest()

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun) buildIcons()

function buildIcons() {
  const png = decodePng(readFileSync(logoPath))
  const gray = grayOf(png)
  const mask = new Uint8Array(png.width * png.height)
  for (let i = 0; i < gray.length; i += 1) mask[i] = gray[i] > 96 ? 1 : 0

  const traced = traceContours(mask, png.width, png.height)
    .map((points) => ({ points, area: polygonArea(points) }))
    .filter((contour) => Math.abs(contour.area) > 40)
    .sort((a, b) => Math.abs(b.area) - Math.abs(a.area))
    .map((contour) => contour.points)

  const simplified = traced.map((points) => rdpClosed(points, 1.35))
  const score = iou(mask, fillEvenOdd(simplified, png.width, png.height))
  if (score < 0.9) throw new Error(`SVG trace drifted from the logo (IoU ${score.toFixed(3)})`)

  const markPath = pathData(simplified)
  const markViewBox = squareViewBox(simplified, 0.07)
  const faviconViewBox = squareViewBox(simplified, 0.16)
  // Extra outline so the hairlines still read at 16–32px. In the favicon
  // viewBox this is about one pixel at 32px and half a pixel at 16px, on top
  // of the strokes already in the trace.
  const faviconStroke = 56

  const markModule = `// Generated by scripts/make-icons.mjs from assets/path-logo.png. Do not edit.
  export const markViewBox = ${JSON.stringify(markViewBox)}
  export const markPath = ${JSON.stringify(markPath)}
  `
  writeFileSync(join(root, 'src/components/mark-path.ts'), markModule)

  const [fx, fy, fw, fh] = faviconViewBox.split(' ')
  const favicon = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="${faviconViewBox}">
    <rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="#000"/>
    <path fill="#fff" stroke="#fff" stroke-width="${faviconStroke}" stroke-linejoin="miter" stroke-miterlimit="2.5" fill-rule="evenodd" d="${markPath}"/>
  </svg>
  `
  writeFileSync(join(root, 'public/favicon.svg'), favicon)

  const outputs = [
    [`public/icon-512-v${iconVersion}.png`, 512, 1],
    [`public/icon-512-maskable-v${iconVersion}.png`, 512, 1],
    [`public/icon-192-v${iconVersion}.png`, 192, 0.82],
    ['public/apple-touch-icon.png', 180, 0.78],
  ]
  for (const [file, size, gamma] of outputs) {
    const pixels = iconFromLogo(gray, png.width, png.height, size, gamma)
    writeFileSync(join(root, file), encodePng(size, pixels))
  }

  for (const stale of ['public/icon-192.png', 'public/icon-512.png', 'public/icon-512-maskable.png']) {
    rmSync(join(root, stale), { force: true })
  }

  console.log(
    `icons v${iconVersion}: trace IoU ${score.toFixed(3)}, ${simplified.length} contours, ${markPath.length} path chars`,
  )
}
