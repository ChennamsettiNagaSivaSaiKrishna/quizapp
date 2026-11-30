// Reads the text in screenshots in this browser, so the server does no extra work. Tesseract and its English
// data are served by the app itself (scripts/ocr-assets.mjs copies them); the browser keeps them after the
// first time. One picture is read at a time, and each set of pictures only once per visit.
const VERSION = '7.0.0'; // the tesseract.js in package.json, which scripts/ocr-assets.mjs checks

let worker = null;
let line = Promise.resolve();
const read = new Map();

function reader() {
  if (!worker) {
    // A worker made from a blob resolves nothing on its own, so every path is a whole address.
    const dir = new URL(`${import.meta.env.BASE_URL}ocr/${VERSION}/`, window.location.origin).href;
    worker = import('tesseract.js')
      .then(({ createWorker }) => createWorker('eng', 1, { workerPath: `${dir}worker.min.js`, corePath: dir, langPath: dir.replace(/\/$/, '') }))
      .catch((error) => {
        worker = null;
        throw error;
      });
  }
  return worker;
}

/** All the text in these pictures (addresses on this site), one after another. */
export function readPictures(urls) {
  const key = urls.join(' ');
  if (!read.has(key)) {
    const job = line.then(async () => {
      const tesseract = await reader();
      const texts = [];
      for (const url of urls) texts.push((await tesseract.recognize(url)).data.text);
      return texts.join('\n');
    });
    line = job.catch(() => {});
    read.set(key, job);
  }
  return read.get(key);
}
