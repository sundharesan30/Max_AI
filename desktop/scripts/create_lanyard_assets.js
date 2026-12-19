import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.join(__dirname, '../src/assets/lanyard')

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true })
}

// 1. Generate valid PNG for lanyard.png (512x128 RGBA image)
function createLanyardPng() {
  const width = 512
  const height = 128
  const rawData = Buffer.alloc(height * (width * 4 + 1))

  for (let y = 0; y < height; y++) {
    const rowOffset = y * (width * 4 + 1)
    rawData[rowOffset] = 0 // Filter type 0 (None)

    for (let x = 0; x < width; x++) {
      const pxOffset = rowOffset + 1 + x * 4
      
      // Cyber neon dark strap background with yellow accent stripes & text pattern
      const isStripe = (y > 20 && y < 28) || (y > 100 && y < 108)
      const isPattern = (x % 128 > 10 && x % 128 < 34 && y > 44 && y < 84)

      if (isStripe) {
        rawData[pxOffset] = 255     // R
        rawData[pxOffset + 1] = 230 // G
        rawData[pxOffset + 2] = 0   // B
        rawData[pxOffset + 3] = 255 // A
      } else if (isPattern) {
        rawData[pxOffset] = 0       // R
        rawData[pxOffset + 1] = 255 // G
        rawData[pxOffset + 2] = 157 // B
        rawData[pxOffset + 3] = 255 // A
      } else {
        rawData[pxOffset] = 16      // R
        rawData[pxOffset + 1] = 18  // G
        rawData[pxOffset + 2] = 22  // B
        rawData[pxOffset + 3] = 255 // A
      }
    }
  }

  // PNG chunks helpers
  function crc32(buf) {
    let c = 0xffffffff
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i]
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
      }
    }
    return (c ^ 0xffffffff) >>> 0
  }

  function makeChunk(type, data) {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length, 0)
    const typeBuf = Buffer.from(type, 'ascii')
    const crcBuf = Buffer.alloc(4)
    const typeAndData = Buffer.concat([typeBuf, data])
    crcBuf.writeUInt32BE(crc32(typeAndData), 0)
    return Buffer.concat([len, typeAndData, crcBuf])
  }

  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdrData = Buffer.alloc(13)
  ihdrData.writeUInt32BE(width, 0)
  ihdrData.writeUInt32BE(height, 4)
  ihdrData[8] = 8  // bit depth
  ihdrData[9] = 6  // color type RGBA
  ihdrData[10] = 0 // compression
  ihdrData[11] = 0 // filter
  ihdrData[12] = 0 // interlace

  const ihdrChunk = makeChunk('IHDR', ihdrData)
  const idatChunk = makeChunk('IDAT', zlib.deflateSync(rawData))
  const iendChunk = makeChunk('IEND', Buffer.alloc(0))

  return Buffer.concat([header, ihdrChunk, idatChunk, iendChunk])
}

// 2. Generate valid card.glb file containing card, clip, clamp nodes
function createCardGlb() {
  // Vertices for Card (Box 1.6 x 2.25 x 0.04)
  const w = 0.8, h = 1.125, d = 0.02
  const cardVertices = new Float32Array([
    // Front face (z = d)
    -w, -h,  d,   w, -h,  d,   w,  h,  d,  -w,  h,  d,
    // Back face (z = -d)
    -w, -h, -d,  -w,  h, -d,   w,  h, -d,   w, -h, -d,
  ])
  const cardNormals = new Float32Array([
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    0, 0,-1,  0, 0,-1,  0, 0,-1,  0, 0,-1,
  ])
  const cardUvs = new Float32Array([
    0, 0,  0.5, 0,  0.5, 0.755,  0, 0.755,
    0.5, 0,  0.5, 0.757,  1.0, 0.757,  1.0, 0,
  ])
  const cardIndices = new Uint16Array([
    0, 1, 2,  0, 2, 3, // front
    4, 5, 6,  4, 6, 7, // back
  ])

  // Vertices for Clip (Small metal loop at top: 0.15 x 0.2 x 0.05)
  const clipVertices = new Float32Array([
    -0.1, 1.15, 0.03,  0.1, 1.15, 0.03,  0.1, 1.35, 0.03, -0.1, 1.35, 0.03,
  ])
  const clipNormals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1
  ])
  const clipUvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1
  ])
  const clipIndices = new Uint16Array([
    0, 1, 2, 0, 2, 3
  ])

  // Vertices for Clamp (Top metal clamp: 0.25 x 0.1 x 0.06)
  const clampVertices = new Float32Array([
    -0.15, 1.08, 0.04,  0.15, 1.08, 0.04,  0.15, 1.18, 0.04, -0.15, 1.18, 0.04,
  ])
  const clampNormals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1
  ])
  const clampUvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1
  ])
  const clampIndices = new Uint16Array([
    0, 1, 2, 0, 2, 3
  ])

  // Buffer layout calculation
  function align4(n) { return (n + 3) & ~3 }

  const cardVertBuf = Buffer.from(cardVertices.buffer)
  const cardNormBuf = Buffer.from(cardNormals.buffer)
  const cardUvBuf   = Buffer.from(cardUvs.buffer)
  const cardIndBuf  = Buffer.from(cardIndices.buffer)

  const clipVertBuf = Buffer.from(clipVertices.buffer)
  const clipNormBuf = Buffer.from(clipNormals.buffer)
  const clipUvBuf   = Buffer.from(clipUvs.buffer)
  const clipIndBuf  = Buffer.from(clipIndices.buffer)

  const clampVertBuf = Buffer.from(clampVertices.buffer)
  const clampNormBuf = Buffer.from(clampNormals.buffer)
  const clampUvBuf   = Buffer.from(clampUvs.buffer)
  const clampIndBuf  = Buffer.from(clampIndices.buffer)

  const binBuffer = Buffer.concat([
    cardVertBuf, cardNormBuf, cardUvBuf, cardIndBuf,
    clipVertBuf, clipNormBuf, clipUvBuf, clipIndBuf,
    clampVertBuf, clampNormBuf, clampUvBuf, clampIndBuf
  ])

  // Padding binBuffer to 4-byte boundary
  const binPadLength = align4(binBuffer.length) - binBuffer.length
  const binPadded = Buffer.concat([binBuffer, Buffer.alloc(binPadLength)])

  // Offsets
  let offset = 0
  const oCardV = offset; offset += cardVertBuf.length
  const oCardN = offset; offset += cardNormBuf.length
  const oCardU = offset; offset += cardUvBuf.length
  const oCardI = offset; offset += cardIndBuf.length

  const oClipV = offset; offset += clipVertBuf.length
  const oClipN = offset; offset += clipNormBuf.length
  const oClipU = offset; offset += clipUvBuf.length
  const oClipI = offset; offset += clipIndBuf.length

  const oClampV = offset; offset += clampVertBuf.length
  const oClampN = offset; offset += clampNormBuf.length
  const oClampU = offset; offset += clampUvBuf.length
  const oClampI = offset; offset += clampIndBuf.length

  const gltfJson = {
    asset: { version: "2.0", generator: "MyMate-Lanyard-Generator" },
    scene: 0,
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: [
      { name: "card", mesh: 0 },
      { name: "clip", mesh: 1 },
      { name: "clamp", mesh: 2 }
    ],
    materials: [
      { name: "base", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], roughnessFactor: 0.8, metallicFactor: 0.5 } },
      { name: "metal", pbrMetallicRoughness: { baseColorFactor: [0.9, 0.9, 0.9, 1], roughnessFactor: 0.2, metallicFactor: 0.9 } }
    ],
    meshes: [
      {
        name: "card",
        primitives: [{
          attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
          indices: 3,
          material: 0
        }]
      },
      {
        name: "clip",
        primitives: [{
          attributes: { POSITION: 4, NORMAL: 5, TEXCOORD_0: 6 },
          indices: 7,
          material: 1
        }]
      },
      {
        name: "clamp",
        primitives: [{
          attributes: { POSITION: 8, NORMAL: 9, TEXCOORD_0: 10 },
          indices: 11,
          material: 1
        }]
      }
    ],
    bufferViews: [
      { buffer: 0, byteOffset: oCardV, byteLength: cardVertBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oCardN, byteLength: cardNormBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oCardU, byteLength: cardUvBuf.length,   target: 34962 },
      { buffer: 0, byteOffset: oCardI, byteLength: cardIndBuf.length,  target: 34963 },

      { buffer: 0, byteOffset: oClipV, byteLength: clipVertBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oClipN, byteLength: clipNormBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oClipU, byteLength: clipUvBuf.length,   target: 34962 },
      { buffer: 0, byteOffset: oClipI, byteLength: clipIndBuf.length,  target: 34963 },

      { buffer: 0, byteOffset: oClampV, byteLength: clampVertBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oClampN, byteLength: clampNormBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oClampU, byteLength: clampUvBuf.length,   target: 34962 },
      { buffer: 0, byteOffset: oClampI, byteLength: clampIndBuf.length,  target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", max: [w, h, d], min: [-w, -h, -d] },
      { bufferView: 1, componentType: 5126, count: 8, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: 8, type: "VEC2" },
      { bufferView: 3, componentType: 5123, count: 12, type: "SCALAR" },

      { bufferView: 4, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 5, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 6, componentType: 5126, count: 4, type: "VEC2" },
      { bufferView: 7, componentType: 5123, count: 6, type: "SCALAR" },

      { bufferView: 8, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 9, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 10, componentType: 5126, count: 4, type: "VEC2" },
      { bufferView: 11, componentType: 5123, count: 6, type: "SCALAR" },
    ],
    buffers: [{ byteLength: binPadded.length }]
  }

  const jsonBuf = Buffer.from(JSON.stringify(gltfJson), 'utf8')
  const jsonPadLength = align4(jsonBuf.length) - jsonBuf.length
  const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc(jsonPadLength, 0x20)]) // Pad with space

  const totalLength = 12 + 8 + jsonPadded.length + 8 + binPadded.length

  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546C67, 0) // "glTF"
  header.writeUInt32LE(2, 4)          // version 2
  header.writeUInt32LE(totalLength, 8)

  const jsonChunkHeader = Buffer.alloc(8)
  jsonChunkHeader.writeUInt32LE(jsonPadded.length, 0)
  jsonChunkHeader.writeUInt32LE(0x4E4F534A, 4) // "JSON"

  const binChunkHeader = Buffer.alloc(8)
  binChunkHeader.writeUInt32LE(binPadded.length, 0)
  binChunkHeader.writeUInt32LE(0x00414E49, 4) // "BIN\0"

  return Buffer.concat([header, jsonChunkHeader, jsonPadded, binChunkHeader, binPadded])
}

fs.writeFileSync(path.join(outDir, 'lanyard.png'), createLanyardPng())
fs.writeFileSync(path.join(outDir, 'card.glb'), createCardGlb())

console.log('Lanyard assets generated successfully in', outDir)
