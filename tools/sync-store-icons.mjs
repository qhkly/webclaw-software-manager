// Usage: node tools/sync-store-icons.mjs /path/to/webclaw-store/public/products/normalized
// The official Store's normalized assets are the source of truth; no hand-edited desktop artwork.
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const source = process.argv[2];
if (!source) throw new Error('Provide the official Store normalized icon directory');
const dest = fileURLToPath(new URL('../src/assets/product-icons/', import.meta.url));
const names = (await readdir(resolve(source))).filter(name => /^[a-z0-9-]+\.png$/.test(name) && name !== 'software-manager.png');
if (!names.length) throw new Error('No official icons found');
await mkdir(dest,{recursive:true});
for (const name of names) {
  const bytes = await readFile(join(source,name));
  if (bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG: '+name);
  await writeFile(join(dest,name),bytes);
}
console.log('Synced '+names.length+' official product icons');
