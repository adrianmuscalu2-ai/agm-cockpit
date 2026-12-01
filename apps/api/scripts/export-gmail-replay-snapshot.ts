import { PrismaClient } from '@prisma/client';
import { open } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { exportGmailReplaySnapshot, gmailReplayKey } from '../src/communications/gmail-replay-suppression';

const prisma = new PrismaClient();
async function main() {
  const path = process.argv[2];
  if (!path || !isAbsolute(path) || process.argv.length !== 3)
    throw new Error('GMAIL_REPLAY_SNAPSHOT_OUTPUT_REQUIRED');
  const snapshot = await exportGmailReplaySnapshot(prisma, gmailReplayKey());
  const file = await open(path, 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify(snapshot) + '\n');
    await file.sync();
  } finally {
    await file.close();
  }
  console.log(JSON.stringify({ status: 'EXPORTED', markers: snapshot.markers.length }));
}
void main().catch(() => {
  console.error('GMAIL_REPLAY_SNAPSHOT_EXPORT_FAILED');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
