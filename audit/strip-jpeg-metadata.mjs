import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const paths = [
  'assets/img/tech-datacenter-cinematic.jpg',
  'assets/img/travel-airport-cinematic.jpg',
];
const standaloneMarkers = new Set([0x01, 0xd8, 0xd9, ...Array.from({ length: 8 }, (_, index) => 0xd0 + index)]);

for (const relativePath of paths) {
  const absolutePath = resolve(root, relativePath);
  const bytes = readFileSync(absolutePath);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error(`${relativePath}: not a JPEG file`);

  const chunks = [bytes.subarray(0, 2)];
  const removed = [];
  let offset = 2;

  while (offset < bytes.length) {
    const markerStart = offset;
    if (bytes[offset] !== 0xff) throw new Error(`${relativePath}: malformed marker at byte ${offset}`);
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xda) {
      chunks.push(bytes.subarray(markerStart));
      offset = bytes.length;
      break;
    }
    if (standaloneMarkers.has(marker)) {
      chunks.push(bytes.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > bytes.length) throw new Error(`${relativePath}: truncated marker 0x${marker.toString(16)}`);
    const length = bytes.readUInt16BE(offset);
    const segmentEnd = offset + length;
    if (length < 2 || segmentEnd > bytes.length) throw new Error(`${relativePath}: malformed marker 0x${marker.toString(16)}`);
    const payload = bytes.subarray(offset + 2, segmentEnd);
    const prefix = payload.subarray(0, 80).toString('latin1');
    const removable = marker === 0xfe
      || marker === 0xed
      || (marker === 0xe1 && (prefix.startsWith('Exif\0\0') || prefix.includes('http://ns.adobe.com/xap/1.0/')));

    if (removable) removed.push(`0x${marker.toString(16).padStart(2, '0')}`);
    else chunks.push(bytes.subarray(markerStart, segmentEnd));
    offset = segmentEnd;
  }

  const output = Buffer.concat(chunks);
  const temporaryPath = `${absolutePath}.metadata-clean`;
  writeFileSync(temporaryPath, output);
  renameSync(temporaryPath, absolutePath);
  console.log(JSON.stringify({ file: relativePath, beforeBytes: bytes.length, afterBytes: output.length, removedMarkers: removed }));
}
