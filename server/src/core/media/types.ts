/** What a file really is, and pictures without what they say about where and when they were taken. */

export type MediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'audio/mp4' | 'audio/ogg' | 'audio/webm';

const text = (bytes: Buffer, start: number, length: number) =>
  bytes.toString('latin1', start, start + length);

export function recognize(bytes: Buffer): MediaType | null {
  if (bytes.length < 16) return null;
  if (bytes.readUIntBE(0, 3) === 0xffd8ff) return 'image/jpeg';
  if (text(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP') return 'image/webp';
  if (text(bytes, 4, 4) === 'ftyp') return 'audio/mp4';
  if (text(bytes, 0, 4) === 'OggS') return 'audio/ogg';
  if (bytes.readUInt32BE(0) === 0x1a45dfa3) return 'audio/webm';
  return null;
}

export function withoutMetadata(bytes: Buffer, type: MediaType): Buffer {
  switch (type) {
    case 'image/jpeg':
      return cleanJpeg(bytes);
    case 'image/png':
      return cleanPng(bytes);
    case 'image/webp':
      return cleanWebp(bytes);
    default:
      return bytes;
  }
}

const END_OF_JPEG = Buffer.from([0xff, 0xd9]);

/** Drops EXIF, XMP, IPTC, comments and whatever follows the picture. Only its direction is written again. */
function cleanJpeg(bytes: Buffer): Buffer {
  const parts = [bytes.subarray(0, 2)];
  let orientation = 1;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xd9) {
    const marker = bytes[at + 1] ?? 0;
    let end = at + 2 + bytes.readUInt16BE(at + 2);
    if (marker === 0xda) end = endOfScan(bytes, end);
    const segment = bytes.subarray(at, end);
    if (marker === 0xe1) orientation = readOrientation(segment.subarray(4)) ?? orientation;
    // Colours need APP0 (JFIF), APP2 (colour profile) and APP14 (Adobe); every other APPn and COM is only words.
    const isWords =
      marker === 0xfe || (marker >= 0xe0 && marker <= 0xef && ![0xe0, 0xe2, 0xee].includes(marker));
    if (!isWords) parts.push(segment);
    at = end;
  }
  if (orientation !== 1) parts.splice(1, 0, orientationSegment(orientation));
  return Buffer.concat([...parts, END_OF_JPEG]);
}

/** Inside picture data a real marker is an 0xff that is not followed by zero or a restart number. */
function endOfScan(bytes: Buffer, from: number): number {
  let at = bytes.indexOf(0xff, from);
  while (at !== -1 && at + 1 < bytes.length) {
    const next = bytes[at + 1] ?? 0;
    if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return at;
    at = bytes.indexOf(0xff, at + 1);
  }
  return bytes.length;
}

function readOrientation(exif: Buffer): number | null {
  if (text(exif, 0, 6) !== 'Exif\0\0' || exif.length < 16) return null;
  const tiff = exif.subarray(6);
  const little = text(tiff, 0, 2) === 'II';
  const u16 = (at: number) =>
    at + 2 > tiff.length ? 0 : little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at);
  const u32 = (at: number) =>
    at + 4 > tiff.length ? 0 : little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at);
  const table = u32(4);
  for (let i = 0; i < u16(table); i += 1) {
    const entry = table + 2 + i * 12;
    if (u16(entry) !== 0x0112) continue;
    const value = u16(entry + 8);
    return value >= 1 && value <= 8 ? value : null;
  }
  return null;
}

/** The shortest EXIF block there is: one entry, tag 0x0112. */
function orientationSegment(orientation: number): Buffer {
  const hex = ['ffe10022457869660000', '49492a0008000000', '0100', '12010300010000000000000000000000'].join(
    '',
  );
  const segment = Buffer.from(hex, 'hex');
  segment.writeUInt8(orientation, 28);
  return segment;
}

const PNG_WORDS = ['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'];

function cleanPng(bytes: Buffer): Buffer {
  const parts = [bytes.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const end = at + 12 + bytes.readUInt32BE(at);
    if (!PNG_WORDS.includes(text(bytes, at + 4, 4))) parts.push(bytes.subarray(at, end));
    at = end;
  }
  return Buffer.concat(parts);
}

function cleanWebp(bytes: Buffer): Buffer {
  const parts = [Buffer.from(bytes.subarray(0, 12))];
  let at = 12;
  while (at + 8 <= bytes.length) {
    const name = text(bytes, at, 4);
    const size = bytes.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2);
    if (name !== 'EXIF' && name !== 'XMP ') {
      const chunk = Buffer.from(bytes.subarray(at, end));
      // The header says which of the two follow.
      if (name === 'VP8X' && chunk.length > 8) chunk.writeUInt8(chunk.readUInt8(8) & ~0b1100, 8);
      parts.push(chunk);
    }
    at = end;
  }
  const clean = Buffer.concat(parts);
  clean.writeUInt32LE(clean.length - 8, 4);
  return clean;
}
