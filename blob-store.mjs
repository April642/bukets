import { list, put, del } from '@vercel/blob';
import fs from 'node:fs/promises';
import path from 'node:path';

const META_PATH = '__edubucket/metadata.json';
const SEED_ROOT = path.join(process.cwd(), 'storage');
const DEFAULTS = {
  'bucket-akademik': ['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'Transkrip_Nilai'],
  'bucket-dosen': ['Data_Dosen', 'RPS', 'Materi_Pengajaran'],
  'bucket-materi': ['Materi_Pertemuan', 'Modul_Kuliah', 'Presentasi'],
  'bucket-administrasi': ['Surat_Menyurat', 'Dokumen_Keuangan', 'Dokumen_Kegiatan'],
  'bucket-arsip': ['Arsip_Akademik', 'Arsip_Mahasiswa', 'Arsip_Dosen'],
};

function requireCredentials() {
  if (!process.env.BLOB_READ_WRITE_TOKEN && !(process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID)) {
    throw new Error('Vercel Blob belum terhubung. Hubungkan Blob Store ke project Vercel terlebih dahulu.');
  }
}
function cleanSegment(s) {
  return String(s || '').replace(/\\/g, '/').split('/').filter(Boolean).map(x => x.replace(/[^A-Za-z0-9._-]/g, '_')).join('/');
}
function mimeFor(name) {
  const ext = path.extname(name).toLowerCase();
  return ({'.pdf':'application/pdf','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.jpg':'image/jpeg','.jpeg':'image/jpeg','.json':'application/json'})[ext] || 'application/octet-stream';
}
async function readMetaBlob() {
  const r = await list({ prefix: META_PATH, limit: 5 });
  const found = r.blobs.find(x => x.pathname === META_PATH);
  if (!found) return null;
  const response = await fetch(found.url, { cache: 'no-store' });
  if (!response.ok) throw new Error('Gagal membaca metadata Bucket Storage dari Blob.');
  return await response.json();
}
async function saveState(state) {
  await put(META_PATH, JSON.stringify(state), {
    access: 'public', addRandomSuffix: false, allowOverwrite: true,
    contentType: 'application/json', cacheControlMaxAge: 60,
  });
}
function blankState() {
  const state = { version: 1, buckets: {} };
  for (const [bucket, folders] of Object.entries(DEFAULTS)) {
    state.buckets[bucket] = { createdAt: new Date().toISOString(), folders: ['', ...folders], files: [] };
  }
  return state;
}
async function seedLocalFiles(state) {
  for (const [bucket, info] of Object.entries(state.buckets)) {
    const root = path.join(SEED_ROOT, bucket);
    try {
      const st = await fs.stat(root);
      if (!st.isDirectory()) continue;
    } catch { continue; }
    async function walk(dir, rel = '') {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const ent of entries) {
        const abs = path.join(dir, ent.name);
        const childRel = rel ? `${rel}/${ent.name}` : ent.name;
        if (ent.isDirectory()) {
          if (!info.folders.includes(childRel)) info.folders.push(childRel);
          await walk(abs, childRel);
        } else if (ent.isFile()) {
          const pathname = `files/${bucket}/${childRel}`;
          const buffer = await fs.readFile(abs);
          const uploaded = await put(pathname, buffer, {
            access: 'public', addRandomSuffix: false, allowOverwrite: true,
            contentType: mimeFor(ent.name), cacheControlMaxAge: 60,
          });
          info.files.push({
            pathname, name: ent.name, folder: rel, size: buffer.length,
            uploadedAt: new Date().toISOString(), url: uploaded.url,
            downloadUrl: uploaded.downloadUrl || uploaded.url,
            contentType: uploaded.contentType || mimeFor(ent.name),
          });
        }
      }
    }
    await walk(root);
  }
}
async function getState() {
  requireCredentials();
  let state = await readMetaBlob();
  if (state) {
    if (!state.buckets || typeof state.buckets !== 'object') throw new Error('Metadata Blob tidak valid.');
    return state;
  }
  state = blankState();
  await seedLocalFiles(state);
  await saveState(state);
  return state;
}
async function removeFiles(files) {
  const urls = files.map(f => f.url || f.pathname).filter(Boolean);
  if (urls.length) await del(urls);
}
async function main(input) {
  const state = await getState();
  const action = input.action || 'snapshot';

  if (action === 'snapshot') return state;

  if (action === 'create_bucket') {
    const name = cleanSegment(input.name);
    if (!/^bucket-[a-z0-9-]{2,40}$/.test(name)) throw new Error('Nama bucket tidak valid.');
    if (state.buckets[name]) throw new Error('Bucket sudah tersedia.');
    state.buckets[name] = { createdAt: new Date().toISOString(), folders: [''], files: [] };
    await saveState(state);
    return { state, message: 'Bucket berhasil dibuat.' };
  }

  if (action === 'create_folder') {
    const bucket = input.bucket;
    const info = state.buckets[bucket];
    if (!info) throw new Error('Bucket tidak ditemukan.');
    const parent = cleanSegment(input.folder || '');
    const name = String(input.name || '').trim();
    if (!name || name.includes('/') || name.includes('\\') || name === '.' || name === '..') throw new Error('Nama folder tidak valid.');
    if (parent && !info.folders.includes(parent)) throw new Error('Folder induk tidak ditemukan.');
    const target = parent ? `${parent}/${name}` : name;
    if (info.folders.includes(target)) throw new Error('Folder sudah ada.');
    info.folders.push(target);
    await saveState(state);
    return { state, message: 'Folder berhasil dibuat.' };
  }

  if (action === 'upload') {
    const bucket = input.bucket;
    const info = state.buckets[bucket];
    if (!info) throw new Error('Bucket tidak ditemukan.');
    const folder = cleanSegment(input.folder || '');
    if (folder && !info.folders.includes(folder)) throw new Error('Folder tujuan tidak ditemukan.');
    const uploadedNames = [];
    for (const item of (input.files || [])) {
      const original = path.basename(String(item.name || 'file'));
      const ext = path.extname(original).toLowerCase();
      if (!['.pdf','.docx','.xlsx','.jpg','.jpeg'].includes(ext)) throw new Error(`Format ${original} tidak diizinkan.`);
      const base = path.basename(original, ext).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[-_.]+|[-_.]+$/g, '') || 'file';
      let filename = `${base}${ext}`;
      let pathname = `files/${bucket}/${folder ? folder + '/' : ''}${filename}`;
      let n = 1;
      while (info.files.some(f => f.pathname === pathname)) {
        filename = `${base}_${n++}${ext}`;
        pathname = `files/${bucket}/${folder ? folder + '/' : ''}${filename}`;
      }
      const buffer = await fs.readFile(item.tmpPath);
      const blob = await put(pathname, buffer, {
        access: 'public', addRandomSuffix: false, allowOverwrite: false,
        contentType: mimeFor(filename), cacheControlMaxAge: 60,
      });
      info.files.push({ pathname, name: filename, folder, size: buffer.length,
        uploadedAt: new Date().toISOString(), url: blob.url,
        downloadUrl: blob.downloadUrl || blob.url, contentType: blob.contentType || mimeFor(filename) });
      uploadedNames.push(filename);
    }
    await saveState(state);
    return { state, uploaded: uploadedNames, message: `${uploadedNames.length} file berhasil diunggah.` };
  }

  if (action === 'delete_item') {
    const info = state.buckets[input.bucket];
    if (!info) throw new Error('Bucket tidak ditemukan.');
    const parent = cleanSegment(input.folder || '');
    const name = String(input.name || '');
    if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) throw new Error('Nama item tidak valid.');
    const target = parent ? `${parent}/${name}` : name;
    if (input.isDir) {
      if (!info.folders.includes(target)) throw new Error('Folder tidak ditemukan.');
      const prefix = `${target}/`;
      const removed = info.files.filter(f => f.folder === target || f.folder.startsWith(prefix));
      await removeFiles(removed);
      info.files = info.files.filter(f => !removed.includes(f));
      info.folders = info.folders.filter(f => f !== target && !f.startsWith(prefix));
    } else {
      const idx = info.files.findIndex(f => f.folder === parent && f.name === name);
      if (idx < 0) throw new Error('File tidak ditemukan.');
      await removeFiles([info.files[idx]]);
      info.files.splice(idx, 1);
    }
    await saveState(state);
    return { state, message: 'Item berhasil dihapus.' };
  }

  if (action === 'delete_bucket') {
    const info = state.buckets[input.bucket];
    if (!info) throw new Error('Bucket tidak ditemukan.');
    await removeFiles(info.files);
    delete state.buckets[input.bucket];
    await saveState(state);
    return { state, message: 'Bucket dan seluruh isinya berhasil dihapus.' };
  }

  throw new Error('Aksi tidak dikenali.');
}

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
try {
  const input = raw ? JSON.parse(raw) : {};
  const result = await main(input);
  process.stdout.write(JSON.stringify({ success: true, data: result }));
} catch (error) {
  process.stdout.write(JSON.stringify({ success: false, message: error?.message || 'Kesalahan penyimpanan cloud.' }));
  process.exitCode = 1;
}
