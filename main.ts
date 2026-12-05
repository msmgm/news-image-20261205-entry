import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const entryPath = path.join(__dirname, 'entry.png');

function validateAndCopy() {
  if (!fs.existsSync(entryPath)) {
    console.error(`Error: entry.png not found at ${entryPath}`);
    process.exit(1);
  }

  const stats = fs.statSync(entryPath);
  const fileSize = stats.size;
  const ONE_MIB = 1024 * 1024;

  if (fileSize > ONE_MIB) {
    console.error(`Error: Image size ${fileSize} bytes exceeds maximum allowed 1 MiB (${ONE_MIB} bytes).`);
    process.exit(1);
  }

  const buffer = fs.readFileSync(entryPath);

  let width = 0;
  let height = 0;
  let validFormat = false;

  // Check PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4E &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0D &&
    buffer[5] === 0x0A &&
    buffer[6] === 0x1A &&
    buffer[7] === 0x0A;

  if (isPng) {
    let offset = 8;
    while (offset + 8 <= buffer.length) {
      const length = buffer.readUInt32BE(offset);
      const type = buffer.toString('ascii', offset + 4, offset + 8);
      if (type === 'IHDR') {
        if (length >= 8 && offset + 8 + 8 <= buffer.length) {
          width = buffer.readUInt32BE(offset + 8);
          height = buffer.readUInt32BE(offset + 12);
          validFormat = true;
        }
        break;
      }
      offset += 12 + length;
    }
    if (!validFormat) {
      console.error('Error: Invalid PNG format or missing IHDR chunk.');
      process.exit(1);
    }
  } else {
    // Check JPEG: SOI marker FF D8
    const isJpeg = buffer.length >= 2 && buffer[0] === 0xFF && buffer[1] === 0xD8;
    if (isJpeg) {
      let offset = 2;
      while (offset < buffer.length) {
        while (offset < buffer.length && buffer[offset] === 0xFF) {
          offset++;
        }
        if (offset >= buffer.length) break;
        const marker = buffer[offset++];
        if (marker === 0xD9 || marker === 0x00 || (marker >= 0xD0 && marker <= 0xD7)) {
          continue;
        }
        if (offset + 2 > buffer.length) break;
        const length = buffer.readUInt16BE(offset);
        if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
          if (length >= 7 && offset + length <= buffer.length) {
            height = buffer.readUInt16BE(offset + 3);
            width = buffer.readUInt16BE(offset + 5);
            validFormat = true;
            break;
          }
        }
        offset += length;
      }
      if (!validFormat) {
        console.error('Error: Invalid JPEG format or missing SOF marker.');
        process.exit(1);
      }
    } else {
      console.error('Error: Image is neither a valid PNG nor JPEG file.');
      process.exit(1);
    }
  }

  if (width > 1024 || height > 1024) {
    console.error(`Error: Image dimensions ${width}x${height} exceed maximum allowed 1024x1024.`);
    process.exit(1);
  }

  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  try {
    fs.mkdirSync(outputDir, { recursive: true });
    const destPath = path.join(outputDir, 'entry.png');
    fs.copyFileSync(entryPath, destPath);

    const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(entryPath)).digest('hex');
    const destHash = crypto.createHash('sha256').update(fs.readFileSync(destPath)).digest('hex');

    if (sourceHash !== destHash) {
      console.error(`Error: SHA-256 integrity check failed. Source hash (${sourceHash}) does not match destination hash (${destHash}).`);
      process.exit(1);
    }

    console.log(`Successfully validated and copied entry.png (${width}x${height}, ${fileSize} bytes) to ${destPath}`);
  } catch (err: any) {
    console.error(`Error: Failed to write to output directory ${outputDir}: ${err.message}`);
    process.exit(1);
  }
}

validateAndCopy();
