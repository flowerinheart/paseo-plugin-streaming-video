#!/usr/bin/env node
import { openSync, closeSync, fstatSync, readSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

function exactRead(fd, length, position) {
  const bytes = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const n = readSync(fd, bytes, done, length - done, position + done);
    if (!n) throw new Error('Truncated MP4 box header');
    done += n;
  }
  return bytes;
}

function inspectBoxes(file) {
  const fd = openSync(file, 'r');
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || !Number.isSafeInteger(stat.size)) throw new Error('Expected a regular file with a supported size');
    const boxes = [];
    let position = 0;
    while (position < stat.size) {
      if (boxes.length >= 10000) throw new Error('Too many top-level MP4 boxes');
      const header = exactRead(fd, 8, position);
      const type = header.toString('ascii', 4, 8);
      let size = header.readUInt32BE(0);
      let headerSize = 8;
      if (size === 1) {
        const extended = exactRead(fd, 8, position + 8).readBigUInt64BE();
        if (extended > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Box size exceeds supported range');
        size = Number(extended);
        headerSize = 16;
      } else if (size === 0) {
        size = stat.size - position;
      }
      if (size < headerSize || size > stat.size - position) throw new Error(`Invalid ${type} box length`);
      boxes.push({ type, offset: position, size });
      position += size;
    }
    return { bytes: stat.size, boxes };
  } finally {
    closeSync(fd);
  }
}

try {
  if (!process.argv[2]) throw new Error('Usage: npm run inspect -- /path/to/video.mp4');
  const file = resolve(process.argv[2]);
  const layout = inspectBoxes(file);
  const metadata = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-show_entries',
    'format=duration,bit_rate:stream=codec_type,codec_name,pix_fmt,width,height',
    '-of', 'json', file,
  ], { encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
  const moov = layout.boxes.find(box => box.type === 'moov');
  const mdat = layout.boxes.find(box => box.type === 'mdat');
  const videos = metadata.streams.filter(stream => stream.codec_type === 'video');
  const audios = metadata.streams.filter(stream => stream.codec_type === 'audio');
  const compatible = videos.length === 1 && videos[0].codec_name === 'h264' && videos[0].pix_fmt === 'yuv420p'
    && audios.length <= 1 && audios.every(stream => stream.codec_name === 'aac');
  const indexedBeforeMedia = Boolean(moov && mdat && moov.offset < mdat.offset);
  const fragmented = layout.boxes.some(box => box.type === 'moof');
  const issues = [];
  if (!moov || !mdat) issues.push('Missing moov or mdat; not a prepared MP4 VOD asset');
  if (!compatible) issues.push('Outside the initial H.264/yuv420p + AAC or silent compatibility target');
  if (!indexedBeforeMedia && moov && mdat) issues.push('Tail moov: prepare a faststart cache copy');
  if (fragmented) issues.push('Fragmented MP4 requires separate playback verification');
  console.log(JSON.stringify({ file, ...layout, metadata, compatible, indexedBeforeMedia, fragmented,
    readyForBrowserVerification: compatible && indexedBeforeMedia && !fragmented, issues }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
