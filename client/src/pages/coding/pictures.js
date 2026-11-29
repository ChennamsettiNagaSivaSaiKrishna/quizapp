// Gets a chosen screenshot ready to send: small ones go as they are, big ones are shrunk in the browser.
// The server checks the result again, so nothing here is trusted.
export const MAX_PICTURES = 3;
const LIMIT = 600 * 1024; // the server's limit for one picture
const AS_IS = 300 * 1024; // under this the original stays, so small text stays sharp
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const base64 = (blob) => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result).split(',')[1]);
  reader.onerror = () => fail(new Error('That file could not be read'));
  reader.readAsDataURL(blob);
});

/** The fingerprint of the student's own file, which helps notice the same file sent twice. */
async function fingerprint(file) {
  // Only on HTTPS or this computer; elsewhere the server still compares what it receives.
  if (!window.crypto?.subtle) return null;
  const hash = await window.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function shrink(file) {
  let picture;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name} is not a picture this browser can open`);
  }
  const canvas = document.createElement('canvas');
  // A long screenshot keeps its width; both sides are bounded.
  let scale = Math.min(1, 1600 / picture.width, 3200 / picture.height);
  let blob = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const draw = canvas.getContext('2d');
    draw.fillStyle = '#fff'; // JPEG has no see-through parts
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.drawImage(picture, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', attempt < 2 ? 0.82 : 0.7));
    if (blob && blob.size <= LIMIT) break;
    scale *= 0.8;
  }
  picture.close();
  if (!blob || blob.size > LIMIT) throw new Error(`${file.name} is too large to send`);
  return blob;
}

export async function preparePicture(file) {
  if (!TYPES.includes(file.type)) throw new Error('Choose PNG, JPG or WebP pictures');
  const blob = file.size <= AS_IS ? file : await shrink(file);
  const [data, source] = await Promise.all([base64(blob), fingerprint(file)]);
  return { data, source, preview: URL.createObjectURL(blob), name: file.name };
}
