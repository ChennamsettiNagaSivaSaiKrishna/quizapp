// The photo files on the server's disk. The database holds one row per file; this holds the pictures.
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const gone = (error) => {
  if (error.code === 'ENOENT') return null;
  throw error;
};

export function photoStore(dir) {
  // Names come from the server, and are still kept inside the folder.
  const pathOf = (name) => join(dir, basename(name));

  return {
    pathOf,

    async write(name, data) {
      await mkdir(dir, { recursive: true });
      await writeFile(pathOf(name), data, { flag: 'wx' });
    },

    /** Size and age of one file, or null when it is not there. */
    info: (name) => stat(pathOf(name)).catch(gone),

    async remove(names) {
      for (const name of names) await rm(pathOf(name), { force: true });
    },

    async list() {
      return (await readdir(dir).catch(gone)) ?? [];
    },
  };
}
