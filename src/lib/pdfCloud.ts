/**
 * Inside Claude: textbook PDFs are kept permanently in the app's own file storage
 * on Claude, not just on this device. A small synced note per PDF
 * (meta "pdfAsset:<id>") says where it is, so every device fetches it by itself,
 * and a device whose local storage was cleared gets its books back.
 * Files over Claude's 32 MB-per-file limit are stored in parts.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { db, getMeta, setMeta } from '../db/db';
import { cap, IN_ARTIFACT, loadCaps } from './platform';

const PART = 30 * 1024 * 1024;
const KEY = 'pdfAsset:';

export interface PdfPointer {
  parts: string[];
  textbookId: string;
  name: string;
  size: number;
  chunkSize: number;
  chunkCount: number;
  pageCount: number;
  hasText: boolean;
  pageOffset?: number;
  addedAt: string;
}

let busy: Promise<void> | null = null;
const progress = new Map<string, string>();
const tell = () => window.dispatchEvent(new Event('dermpath-pdfcloud'));
/** Per-PDF status for the textbook list, e.g. "Saving to Claude… 40%". */
export const cloudStatus = (id: string) => progress.get(id);
export const isCloudPdf = async (id: string) => !!(await getMeta<PdfPointer | null>(KEY + id, null));

/** Save one PDF to Claude now (a newly added one). */
export async function upload(id: string): Promise<boolean> {
  const assets = cap('assets');
  const f = await db.pdfs.get(id);
  if (!assets || !f) return false;
  const parts: string[] = [];
  const n = Math.max(1, Math.ceil(f.size / PART));
  try {
    for (let p = 0; p < n; p++) {
      const pieces: ArrayBuffer[] = [];
      for (let i = Math.floor((p * PART) / f.chunkSize); i * f.chunkSize < Math.min(f.size, (p + 1) * PART); i++) {
        const row = await db.pdfChunks.get([id, i]);
        if (!row) return false;
        pieces.push(row.data);
      }
      // parts line up with the 4 MB chunks (30 MB isn't a multiple, so cut exactly)
      const all = new Blob(pieces);
      const start = p * PART - Math.floor((p * PART) / f.chunkSize) * f.chunkSize;
      const blob = all.slice(start, start + Math.min(PART, f.size - p * PART), 'application/pdf');
      progress.set(id, `Saving to Claude… ${Math.round((p / n) * 100)}%`);
      tell();
      parts.push((await assets.upload(blob, { type: 'application/pdf' })).id);
    }
    const ptr: PdfPointer = { parts, textbookId: f.textbookId, name: f.name, size: f.size, chunkSize: f.chunkSize, chunkCount: f.chunkCount, pageCount: f.pageCount, hasText: f.hasText, pageOffset: f.pageOffset, addedAt: f.addedAt };
    await setMeta(KEY + id, ptr);
    return true;
  } catch (e) {
    // don't leave half-uploaded parts behind
    for (const a of parts) await assets.delete(a).catch(() => undefined);
    const code = (e as { code?: string })?.code;
    if (code === 'quota_or_state') progress.set(id, 'Claude storage for this app is full — kept on this device only');
    return false;
  } finally {
    if (progress.get(id)?.startsWith('Saving')) progress.delete(id);
    tell();
  }
}

async function download(id: string, ptr: PdfPointer): Promise<boolean> {
  try {
    let written = 0;
    let chunk = 0;
    let carry = new Uint8Array(0);
    for (let p = 0; p < ptr.parts.length; p++) {
      progress.set(id, `Downloading from Claude… ${Math.round((p / ptr.parts.length) * 100)}%`);
      tell();
      const r = await fetch('/_blob/' + ptr.parts[p]);
      if (!r.ok) throw new Error('missing');
      const buf = new Uint8Array(await r.arrayBuffer());
      const joined = new Uint8Array(carry.length + buf.length);
      joined.set(carry);
      joined.set(buf, carry.length);
      let off = 0;
      while (joined.length - off >= ptr.chunkSize || (p === ptr.parts.length - 1 && off < joined.length)) {
        const piece = joined.slice(off, off + ptr.chunkSize);
        await db.pdfChunks.put({ fileId: id, index: chunk++, data: piece.buffer });
        off += piece.length;
        written += piece.length;
      }
      carry = joined.slice(off);
    }
    if (written !== ptr.size) throw new Error('size');
    await db.pdfs.put({ id, fingerprint: id, textbookId: ptr.textbookId, name: ptr.name, size: ptr.size, chunkSize: ptr.chunkSize, chunkCount: ptr.chunkCount, pageCount: ptr.pageCount, hasText: ptr.hasText, pageOffset: ptr.pageOffset, addedAt: ptr.addedAt });
    return true;
  } catch {
    await db.pdfChunks.where('fileId').equals(id).delete().catch(() => undefined);
    return false;
  } finally {
    progress.delete(id);
    tell();
  }
}

/** Saves this device's PDFs to Claude, and fetches ones saved from other devices. */
export function syncPdfs(): Promise<void> {
  if (!IN_ARTIFACT) return Promise.resolve();
  busy ??= (async () => {
    await loadCaps();
    if (!cap('assets')) return;
    const rows = await db.meta.where('key').startsWith(KEY).toArray();
    const known = new Map(rows.map((r) => [r.key.slice(KEY.length), r.value as PdfPointer | null]));
    let fetched = 0;
    for (const f of await db.pdfs.toArray()) if (!known.has(f.id)) await upload(f.id);
    for (const [id, ptr] of known) {
      if (!ptr || (await db.pdfs.get(id))) continue;
      if (!(await db.textbooks.get(ptr.textbookId))) continue;
      if (await download(id, ptr)) fetched++;
    }
    if (fetched) void import('./bookSearch').then((m) => m.indexPendingPdfs());
  })().finally(() => (busy = null));
  return busy;
}

/** When a PDF is deleted on purpose: remove it from Claude too (every device). */
export async function forgetPdfs(ids: string[]) {
  if (!IN_ARTIFACT) return;
  const assets = cap('assets');
  for (const id of ids) {
    const ptr = await getMeta<PdfPointer | null>(KEY + id, null);
    if (!ptr) continue;
    await setMeta(KEY + id, null);
    if (assets) for (const a of ptr.parts) await assets.delete(a).catch(() => undefined);
  }
}

/** A deleted PDF, removed from Claude on another device, leaves this device too. */
export async function dropForgotten() {
  if (!IN_ARTIFACT) return;
  for (const r of await db.meta.where('key').startsWith(KEY).toArray()) {
    if (r.value !== null) continue;
    const id = r.key.slice(KEY.length);
    if (!(await db.pdfs.get(id))) continue;
    await db.transaction('rw', [db.pdfs, db.pdfChunks, db.pdfPages], async () => {
      await db.pdfChunks.where('fileId').equals(id).delete();
      await db.pdfPages.where('fileId').equals(id).delete();
      await db.pdfs.delete(id);
    });
  }
}
