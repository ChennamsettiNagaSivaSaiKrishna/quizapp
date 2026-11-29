// Reads a zip from disk through its table of contents, one entry at a time, checking each entry's CRC.
// Zip64 (over 65,535 entries or 4 GB) is refused; a backup of this app is far smaller.
import { open } from 'node:fs/promises';
import { crc32, inflateRawSync } from 'node:zlib';

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

const broken = (why) => Object.assign(new Error(`the zip file is damaged (${why})`), { zip: true });

export async function openZip(path, { maxEntries, maxBytes }) {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const tail = Buffer.alloc(Math.min(size, 22 + 65535));
    await file.read(tail, 0, tail.length, size - tail.length);
    let at = -1;
    for (let i = tail.length - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === END) {
        at = i;
        break;
      }
    }
    if (at < 0) throw broken('no table of contents');
    const count = tail.readUInt16LE(at + 10);
    const listSize = tail.readUInt32LE(at + 12);
    const listAt = tail.readUInt32LE(at + 16);
    if (count === 0xffff || listAt === 0xffffffff || listSize === 0xffffffff) throw broken('too large for this app');
    if (count > maxEntries) throw broken('too many files inside');
    if (listAt + listSize > size) throw broken('the table of contents points past the end');

    const list = Buffer.alloc(listSize);
    await file.read(list, 0, listSize, listAt);
    const entries = [];
    let total = 0;
    for (let i = 0, n = 0; n < count; n += 1) {
      if (i + 46 > list.length || list.readUInt32LE(i) !== CENTRAL) throw broken('a damaged entry');
      const flags = list.readUInt16LE(i + 8);
      const nameLength = list.readUInt16LE(i + 28);
      const entry = {
        method: list.readUInt16LE(i + 10),
        crc: list.readUInt32LE(i + 16),
        packed: list.readUInt32LE(i + 20),
        bytes: list.readUInt32LE(i + 24),
        offset: list.readUInt32LE(i + 42),
        name: list.subarray(i + 46, i + 46 + nameLength).toString('utf8'),
      };
      if (flags & 1) throw broken('it is password protected');
      if (entry.method !== 0 && entry.method !== 8) throw broken('an unknown kind of compression');
      total += entry.bytes;
      if (total > maxBytes) throw broken('too large once unpacked');
      entries.push(entry);
      i += 46 + nameLength + list.readUInt16LE(i + 30) + list.readUInt16LE(i + 32);
    }

    /** The entry's contents, unpacked and checked. */
    async function read(entry) {
      const head = Buffer.alloc(30);
      await file.read(head, 0, 30, entry.offset);
      if (head.readUInt32LE(0) !== LOCAL) throw broken(`${entry.name} is missing`);
      const start = entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      if (start + entry.packed > size) throw broken(`${entry.name} is cut short`);
      const packed = Buffer.alloc(entry.packed);
      await file.read(packed, 0, entry.packed, start);
      let data;
      try {
        data = entry.method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: Math.max(1, entry.bytes) });
      } catch {
        throw broken(`${entry.name} cannot be unpacked`);
      }
      if (data.length !== entry.bytes || crc32(data) !== entry.crc) throw broken(`${entry.name} does not match its checksum`);
      return data;
    }

    return { entries, read, close: () => file.close() };
  } catch (error) {
    await file.close();
    throw error;
  }
}
