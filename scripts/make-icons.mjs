import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'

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

function progressIcon(size, inset) {
  return png(size, (x, y) => {
    const barH = Math.max(4, Math.round(size * 0.018))
    const y0 = Math.round((size - barH) / 2)
    const x0 = Math.round(size * inset)
    const x1 = Math.round(size * (1 - inset))
    const fillEnd = x0 + Math.round((x1 - x0) * 0.56)
    if (y >= y0 && y < y0 + barH && x >= x0 && x < x1) {
      return x < fillEnd ? [255, 255, 255, 255] : [42, 42, 42, 255]
    }
    return [0, 0, 0, 255]
  })
}

writeFileSync('public/icon-192.png', progressIcon(192, 0.22))
writeFileSync('public/icon-512.png', progressIcon(512, 0.22))
writeFileSync('public/icon-512-maskable.png', progressIcon(512, 0.32))
writeFileSync('public/apple-touch-icon.png', progressIcon(180, 0.24))
