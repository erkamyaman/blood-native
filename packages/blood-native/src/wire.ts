const decoder: { decode(bytes: Uint8Array): string } | null =
  typeof TextDecoder === 'function' ? new TextDecoder() : null

export function decodeUtf8(bytes: Uint8Array, from: number, to: number): string {
  let out = ''
  let ascii = true
  for (let i = from; i < to; i++) {
    if (bytes[i] > 127) {
      ascii = false
      break
    }
  }
  if (ascii && to - from < 1024) {
    for (let i = from; i < to; i++) out += String.fromCharCode(bytes[i])
    return out
  }
  if (decoder) return decoder.decode(bytes.subarray(from, to))
  for (let i = from; i < to; ) {
    const b = bytes[i++]
    let point = b
    if (b >= 240) point = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63)
    else if (b >= 224) point = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63)
    else if (b >= 192) point = ((b & 31) << 6) | (bytes[i++] & 63)
    out += String.fromCodePoint(point)
  }
  return out
}

export function encodeUtf8(text: string): number[] {
  const out: number[] = []
  for (let i = 0; i < text.length; i++) {
    let point = text.charCodeAt(i)
    if (point < 128) {
      out.push(point)
      continue
    }
    if (point >= 0xd800 && point < 0xdc00) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0
      if (next >= 0xdc00 && next < 0xe000) {
        point = 0x10000 + ((point - 0xd800) << 10) + (next - 0xdc00)
        i++
      } else {
        point = 0xfffd
      }
    } else if (point >= 0xdc00 && point < 0xe000) {
      point = 0xfffd
    }
    if (point < 0x800) out.push(192 | (point >> 6), 128 | (point & 63))
    else if (point < 0x10000) out.push(224 | (point >> 12), 128 | ((point >> 6) & 63), 128 | (point & 63))
    else out.push(240 | (point >> 18), 128 | ((point >> 12) & 63), 128 | ((point >> 6) & 63), 128 | (point & 63))
  }
  return out
}

const scratchF32 = new Float32Array(1)
const scratchU32 = new Uint32Array(scratchF32.buffer)

const HEADER = 3

export class Writer {
  words = new Uint32Array(256)
  bytes = new Uint8Array(this.words.buffer)
  length = HEADER

  get empty(): boolean {
    return this.length === HEADER
  }

  clear(): void {
    this.length = HEADER
  }

  stamp(time: number, minutes: number): void {
    this.words[0] = time % 0x100000000
    this.words[1] = Math.floor(time / 0x100000000)
    this.words[2] = minutes
  }

  moveFirst(from: number): void {
    const moved = this.words.slice(from, this.length)
    this.words.copyWithin(HEADER + moved.length, HEADER, from)
    this.words.set(moved, HEADER)
  }

  word(value: number): void {
    if (this.length === this.words.length) {
      const next = new Uint32Array(this.words.length * 2)
      next.set(this.words)
      this.words = next
      this.bytes = new Uint8Array(next.buffer)
    }
    this.words[this.length++] = value
  }

  num(value: number): void {
    scratchF32[0] = value
    this.word(scratchU32[0])
  }

  str(text: string): void {
    const bytes = encodeUtf8(text)
    this.word(bytes.length)
    for (let i = 0; i < bytes.length; i += 4) {
      this.word((bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0)
    }
  }
}

export class Output {
  at = 0
  length = 0
  words: Uint32Array
  floats: Float32Array
  bytes: Uint8Array

  constructor(size: number) {
    const buffer = new ArrayBuffer((size + 3) & ~3)
    this.words = new Uint32Array(buffer)
    this.floats = new Float32Array(buffer)
    this.bytes = new Uint8Array(buffer)
  }

  begin(byteLength: number): void {
    this.at = 0
    this.length = byteLength >> 2
  }

  word(): number {
    return this.words[this.at++]
  }

  num(): number {
    return this.floats[this.at++]
  }

  str(): string {
    const size = this.words[this.at++]
    const from = this.at * 4
    this.at += (size + 3) >> 2
    return decodeUtf8(this.bytes, from, from + size)
  }
}
