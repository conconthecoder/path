// Build the Mac app icon and the menu-bar template from assets/path-logo.png.
//   node scripts/make-desktop-icons.mjs
//
// The app icon keeps the logo's black frame. The menu-bar icon is a template:
// the mark's alpha on a clear field, so macOS tints it for light and dark bars.

import { deflateSync, inflateSync, crc32 } from 'node:zlib'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const logoPath = join(root, 'assets/path-logo.png')
const outDir = join(root, 'desktop/src-tauri/icons')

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

function encodeRgba(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1)
    raw[row] = 0
    rgba.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function sampleMax(gray, width, height, x0, y0, x1, y1) {
  const ix0 = Math.max(0, Math.floor(x0))
  const iy0 = Math.max(0, Math.floor(y0))
  const ix1 = Math.min(width - 1, Math.max(ix0, Math.ceil(x1) - 1))
  const iy1 = Math.min(height - 1, Math.max(iy0, Math.ceil(y1) - 1))
  let max = 0
  for (let iy = iy0; iy <= iy1; iy += 1) {
    const row = iy * width
    for (let ix = ix0; ix <= ix1; ix += 1) max = Math.max(max, gray[row + ix])
  }
  return max
}

function sample(gray, width, height, x0, y0, x1, y1) {
  const ix0 = Math.max(0, Math.floor(x0))
  const iy0 = Math.max(0, Math.floor(y0))
  const ix1 = Math.min(width - 1, Math.ceil(x1) - 1)
  const iy1 = Math.min(height - 1, Math.ceil(y1) - 1)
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
  return cover > 0 ? sum / cover : 0
}

function lift(value, gamma) {
  const unit = Math.max(0, Math.min(1, value / 255))
  if (gamma === 1 || unit === 0 || unit === 1) return unit * 255
  return unit ** gamma * 255
}

function iconFromLogo(gray, width, height, size, gamma) {
  const rgba = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    const y0 = (y * height) / size
    const y1 = ((y + 1) * height) / size
    for (let x = 0; x < size; x += 1) {
      const x0 = (x * width) / size
      const x1 = ((x + 1) * width) / size
      const value = Math.round(lift(sample(gray, width, height, x0, y0, x1, y1), gamma))
      const i = (y * size + x) * 4
      rgba[i] = value
      rgba[i + 1] = value
      rgba[i + 2] = value
      rgba[i + 3] = 255
    }
  }
  return rgba
}

function contentBounds(gray, width, height, threshold) {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (gray[y * width + x] <= threshold) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: width, h: height }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

// Tight, black-on-clear mark. Alpha is the stroke, which is what a macOS
// template image uses. A 1px pad keeps the mark off the status-item edges.
function trayTemplate(gray, width, height, size) {
  const bounds = contentBounds(gray, width, height, 18)
  const pad = size >= 40 ? 2 : 1
  const inner = size - pad * 2
  const side = Math.max(bounds.w, bounds.h)
  const scale = inner / side
  const drawnW = bounds.w * scale
  const drawnH = bounds.h * scale
  const originX = (size - drawnW) / 2
  const originY = (size - drawnH) / 2
  const alpha = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sx0 = bounds.x + (x - originX) / scale
      const sy0 = bounds.y + (y - originY) / scale
      const sx1 = bounds.x + (x + 1 - originX) / scale
      const sy1 = bounds.y + (y + 1 - originY) / scale
      if (sx1 <= bounds.x || sy1 <= bounds.y || sx0 >= bounds.x + bounds.w || sy0 >= bounds.y + bounds.h) {
        continue
      }
      // Max coverage keeps the hairline strokes from washing out at menu-bar size.
      alpha[y * size + x] = sampleMax(gray, width, height, sx0, sy0, sx1, sy1)
    }
  }
  const rgba = Buffer.alloc(size * size * 4)
  for (let i = 0; i < alpha.length; i += 1) {
    rgba[i * 4 + 3] = alpha[i] > 36 ? 255 : 0
  }
  return rgba
}

function icns(entries) {
  const chunks = entries.map(({ type, png }) => {
    const header = Buffer.alloc(8)
    header.write(type, 0, 4, 'ascii')
    header.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([header, png])
  })
  const body = Buffer.concat(chunks)
  const header = Buffer.alloc(8)
  header.write('icns', 0, 4, 'ascii')
  header.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([header, body])
}

function gammaFor(size) {
  if (size <= 32) return 0.5
  if (size <= 64) return 0.62
  if (size <= 128) return 0.75
  if (size <= 256) return 0.88
  return 1
}

const png = decodePng(readFileSync(logoPath))
const gray = grayOf(png)
mkdirSync(outDir, { recursive: true })

const appSizes = [16, 32, 64, 128, 256, 512, 1024]
const appPngs = new Map()
for (const size of appSizes) {
  const rgba = iconFromLogo(gray, png.width, png.height, size, gammaFor(size))
  appPngs.set(size, encodeRgba(size, size, rgba))
}

const files = [
  ['32x32.png', appPngs.get(32)],
  ['128x128.png', appPngs.get(128)],
  ['128x128@2x.png', appPngs.get(256)],
  ['icon.png', appPngs.get(512)],
  [
    'icon.icns',
    icns([
      { type: 'icp4', png: appPngs.get(16) },
      { type: 'icp5', png: appPngs.get(32) },
      { type: 'icp6', png: appPngs.get(64) },
      { type: 'ic07', png: appPngs.get(128) },
      { type: 'ic08', png: appPngs.get(256) },
      { type: 'ic09', png: appPngs.get(512) },
      { type: 'ic10', png: appPngs.get(1024) },
      { type: 'ic11', png: appPngs.get(32) },
      { type: 'ic12', png: appPngs.get(64) },
      { type: 'ic13', png: appPngs.get(256) },
      { type: 'ic14', png: appPngs.get(512) },
    ]),
  ],
  ['tray-template.png', encodeRgba(22, 22, trayTemplate(gray, png.width, png.height, 22))],
  ['tray-template@2x.png', encodeRgba(44, 44, trayTemplate(gray, png.width, png.height, 44))],
]

for (const [name, data] of files) {
  writeFileSync(join(outDir, name), data)
}

const tray = trayTemplate(gray, png.width, png.height, 22)
let opaque = 0
for (let i = 0; i < tray.length; i += 4) if (tray[i + 3] > 40) opaque += 1
if (opaque < 12) throw new Error('Menu-bar template lost the mark')
console.log(`desktop icons: ${files.length} files, tray mark ${opaque}px`)
