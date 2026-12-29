/**
 * Full backup: everything in one file, including textbook PDFs and Anki images.
 * Used to move to a new device or a new web address. It's a zip:
 *   data.json            the normal backup (cards, questions, progress, notes…)
 *   pdfs.json            your textbook PDF list
 *   pdf/<id>/<n>         PDF data, in the app's 4 MB slices
 *   media.json, media/<n> Anki images
 * The searchable page text isn't included: it's rebuilt automatically after import.
 */
import { Zip, ZipPassThrough } from 'fflate';
import { db } from './db';
import { IN_ARTIFACT } from '../lib/platform';
import { exportAll, importAll, validateBackup, type BackupFile } from './backup';
import type { BookFile, MediaFile } from './types';

export const FULL_EXT = IN_ARTIFACT ? '.zip' : '.dermpath'; // Claude only saves common file types

export async function exportFull(onProgress?: (text: string) => void): Promise<Blob> {
  const parts: BlobPart[] = [];
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  let error: unknown = null;
  // gather output into Blobs every ~16 MB, so the browser can keep it out of memory
  const flush = () => {
    if (pending.length) parts.push(new Blob(pending as BlobPart[]));
    pending = [];
    pendingBytes = 0;
  };
  const zip = new Zip((err, chunk) => {
    if (err) error = err;
    else {
      pending.push(chunk);
      pendingBytes += chunk.length;
      if (pendingBytes > 16_000_000) flush();
    }
  });
  const add = (name: string, data: Uint8Array) => {
    const f = new ZipPassThrough(name); // stored as-is: PDFs and images are already compressed
    zip.add(f);
    f.push(data, true);
    if (error) throw error;
  };
  const text = (s: string) => new TextEncoder().encode(s);

  onProgress?.('Saving your data…');
  add('data.json', text(JSON.stringify(await exportAll())));

  const pdfs = await db.pdfs.toArray();
  add('pdfs.json', text(JSON.stringify(pdfs)));
  let n = 0;
  for (const f of pdfs) {
    n++;
    onProgress?.(`Adding textbook ${n} of ${pdfs.length}: ${f.name}`);
    for (let i = 0; i < f.chunkCount; i++) {
      const c = await db.pdfChunks.get([f.id, i]);
      if (c) add(`pdf/${f.id}/${i}`, new Uint8Array(c.data));
    }
  }

  // the image list goes first, so import can save each image as soon as it arrives
  const names = (await db.media.toCollection().primaryKeys()) as string[];
  add('media.json', text(JSON.stringify(names.map((name, i) => ({ name, file: `media/${i}` })))));
  for (let i = 0; i < names.length; i++) {
    if (i % 200 === 0) onProgress?.(`Adding Anki images ${i + 1}–${Math.min(names.length, i + 200)} of ${names.length}`);
    const m = await db.media.get(names[i]);
    if (m) add(`media/${i}`, new Uint8Array(await m.blob.arrayBuffer()));
  }
  zip.end();
  if (error) throw error;
  flush();
  return new Blob(parts, { type: 'application/zip' });
}

export interface FullSummary {
  backup: BackupFile;
  pdfs: number;
  media: number;
}

/** Replaces everything on this device with the contents of a full backup. */
export async function importFull(file: File, onProgress?: (text: string) => void): Promise<FullSummary> {
  const { streamZip } = await import('../lib/anki/importApkg');
  const dec = new TextDecoder();
  let backup: BackupFile | null = null;
  let pdfs: BookFile[] = [];
  const { mimeFor } = await import('../lib/anki/importApkg');
  const mediaName = new Map<string, string>();
  let mediaBatch: MediaFile[] = [];
  let mediaCount = 0;
  const saveMedia = async () => {
    if (mediaBatch.length) await db.media.bulkPut(mediaBatch);
    mediaBatch = [];
  };
  let cleared = false;
  let chunks = 0;

  // data first (it's at the start of the file), then PDFs and images as they stream in
  const clear = async () => {
    if (cleared) return;
    cleared = true;
    await db.transaction('rw', [db.pdfs, db.pdfChunks, db.pdfPages, db.media], async () => {
      await db.pdfs.clear();
      await db.pdfChunks.clear();
      await db.pdfPages.clear();
      await db.media.clear();
    });
  };

  await streamZip(
    file,
    () => true,
    async (name, data) => {
      if (name === 'data.json') {
        backup = validateBackup(JSON.parse(dec.decode(data)));
        onProgress?.('Restoring your data…');
        await importAll(backup);
        await clear();
      } else if (name === 'pdfs.json') {
        pdfs = JSON.parse(dec.decode(data)) as BookFile[];
        await clear();
        // page text is rebuilt in the background after import
        await db.pdfs.bulkPut(pdfs.map((p) => ({ ...p, indexedPages: 0 })));
      } else if (name.startsWith('pdf/')) {
        const [, fileId, idx] = name.split('/');
        await db.pdfChunks.put({ fileId, index: Number(idx), data: data.slice().buffer });
        if (++chunks % 10 === 0) onProgress?.(`Restoring textbooks… ${((chunks * 4) / 1024).toFixed(1)} GB`);
      } else if (name === 'media.json') {
        for (const m of JSON.parse(dec.decode(data)) as { name: string; file: string }[]) mediaName.set(m.file, m.name);
      } else if (name.startsWith('media/')) {
        const n = mediaName.get(name);
        if (!n) return;
        mediaBatch.push({ name: n, blob: new Blob([data.slice()], { type: mimeFor(n) }) });
        mediaCount++;
        if (mediaBatch.length >= 200) {
          await saveMedia();
          onProgress?.(`Restoring Anki images… ${mediaCount}`);
        }
      }
    },
  );
  await saveMedia();
  if (!backup) throw new Error('This file is not a Derm Path full backup.');
  void import('../lib/bookSearch').then((m) => m.indexPendingPdfs());
  return { backup, pdfs: pdfs.length, media: mediaCount };
}
