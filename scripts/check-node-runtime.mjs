import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const expected = readFileSync(new URL('.nvmrc', root), 'utf8').trim();

if (process.versions.node !== expected) {
  throw new Error(`Node ${expected} is required; found ${process.versions.node}`);
}

for (const [file, variant] of [
  ['deploy/cloud/api.Dockerfile', 'bookworm-slim'],
  ['deploy/cloud/web.Dockerfile', 'bookworm-slim'],
  ['deploy/field-test/gateway.Dockerfile', 'alpine'],
]) {
  const contents = readFileSync(new URL(file, root), 'utf8');
  const images = [...contents.matchAll(/^FROM\s+node:(\S+)/gim)].map((match) => match[1]);
  if (images.length === 0 || images.some((image) => image !== `${expected}-${variant}`)) {
    throw new Error(`${file} must use node:${expected}-${variant} in every Node stage`);
  }
}

console.log(`Node runtime contract verified: ${expected}`);
