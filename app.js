const $ = s => document.querySelector(s);
const modal = $('#modal'), modalTitle = $('#modalTitle'), modalDesc = $('#modalDesc'), modalInput = $('#modalInput'), confirmModal = $('#confirmModal');
let modalAction = null;

function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (bad ? ' error' : '');
  setTimeout(() => t.className = 'toast', 3500);
}

function openModal(title, desc, placeholder, action) {
  modalTitle.textContent = title;
  modalDesc.textContent = desc;
  modalInput.placeholder = placeholder;
  modalInput.value = '';
  modalAction = action;
  modal.classList.add('open');
  modalInput.focus();
}

function closeModal() {
  modal.classList.remove('open');
  modalAction = null;
}

$('#closeModal').onclick = closeModal;
$('#cancelModal').onclick = closeModal;
modal.onclick = e => { if (e.target === modal) closeModal(); };

async function post(data) {
  const fd = new FormData();
  Object.entries(data).forEach(([k, v]) => fd.append(k, v));
  const r = await fetch('api/action.php', { method: 'POST', body: fd });
  return r.json();
}

$('#newBucketBtn').onclick = () => openModal('Buat bucket baru', 'Nama bucket harus diawali dengan bucket-.', 'bucket-penelitian', async name => {
  const r = await post({ action: 'create_bucket', name });
  if (r.success) location.href = '?bucket=' + encodeURIComponent(name);
  else toast(r.message, true);
});

$('#newFolderBtn').onclick = () => openModal('Buat folder baru', 'Folder akan dibuat pada lokasi yang sedang dibuka.', 'Nama folder', async name => {
  const r = await post({ action: 'create_folder', bucket: APP_CONFIG.bucket, folder: APP_CONFIG.folder, name });
  if (r.success) location.reload();
  else toast(r.message, true);
});

confirmModal.onclick = async () => {
  const name = modalInput.value.trim();
  if (!name) { toast('Nama tidak boleh kosong.', true); return; }
  const action = modalAction;
  closeModal();
  await action(name);
};

$('#deleteBucketBtn').onclick = async () => {
  if (!confirm('Yakin ingin menghapus bucket ' + APP_CONFIG.bucket + ' beserta seluruh folder dan file di dalamnya?')) return;
  const r = await post({ action: 'delete_bucket', bucket: APP_CONFIG.bucket });
  if (r.success) { toast(r.message); setTimeout(() => location.href = 'index.php', 700); }
  else toast(r.message, true);
};

$('#uploadBtn').onclick = () => $('#fileInput').click();

async function upload(files) {
  if (!files.length) return;
  const fd = new FormData();
  fd.append('action', 'upload');
  fd.append('bucket', APP_CONFIG.bucket);
  fd.append('folder', APP_CONFIG.folder);
  [...files].forEach(f => fd.append('files[]', f));
  try {
    const r = await fetch('api/action.php', { method: 'POST', body: fd }).then(x => x.json());
    toast(r.message, !r.success);
    if (r.uploaded?.length) setTimeout(() => location.reload(), 900);
  } catch (e) {
    toast('Terjadi kesalahan saat mengunggah.', true);
  }
}

$('#fileInput').addEventListener('change', e => { upload(e.target.files); e.target.value = ''; });

const dz = $('#dropzone');
['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('dragover'); }));
['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('dragover'); }));
dz.addEventListener('drop', e => upload(e.dataTransfer.files));

function bindDeleteButtons() {
  document.querySelectorAll('.delete-item').forEach(btn => btn.onclick = async () => {
    if (!confirm('Hapus ' + btn.dataset.name + '?')) return;
    const r = await post({ action: 'delete_item', bucket: APP_CONFIG.bucket, folder: APP_CONFIG.folder, name: btn.dataset.name, is_dir: btn.dataset.dir });
    toast(r.message, !r.success);
    if (r.success) setTimeout(() => location.reload(), 600);
  });
}
bindDeleteButtons();

const fileTableBody = $('#fileTable');
const initialTableHTML = fileTableBody ? fileTableBody.innerHTML : '';

async function handleSearch(e) {
  const q = e.target.value.trim();
  if (!fileTableBody) return;

  if (!q) {
    fileTableBody.innerHTML = initialTableHTML;
    bindDeleteButtons();
    return;
  }

  try {
    const data = await fetch('api/search.php?q=' + encodeURIComponent(q)).then(r => r.json());
    fileTableBody.innerHTML = '';
    const matches = data.results || [];
    if (!matches.length) {
      fileTableBody.innerHTML = '<tr><td colspan="5" class="empty-state">Tidak ada file yang cocok dengan kata kunci.</td></tr>';
      return;
    }
    matches.forEach(x => {
      const tr = document.createElement('tr');
      const td = document.createElement('td'); td.textContent = '▤ ' + x.name;
      const t2 = document.createElement('td'); t2.textContent = x.bucket;
      const t3 = document.createElement('td'); t3.textContent = x.size < 1024 ? x.size + ' B' : (x.size / 1024).toFixed(1) + ' KB';
      const t4 = document.createElement('td'); t4.textContent = x.path;
      const t5 = document.createElement('td');
      const a = document.createElement('a');
      a.className = 'action-link';
      a.textContent = 'Unduh';
      a.href = 'api/file.php?bucket=' + encodeURIComponent(x.bucket) + '&path=' + encodeURIComponent(x.path);
      t5.append(a);
      [td, t2, t3, t4, t5].forEach(t => tr.append(t));
      fileTableBody.append(tr);
    });
  } catch (err) {
    toast('Pencarian gagal.', true);
  }
}

const searchInput = $('#searchInput');
if (searchInput) {
  searchInput.addEventListener('input', handleSearch);
  searchInput.addEventListener('search', handleSearch);
}

// Jam real-time WIB dengan lock agar interval tidak ganda.
let liveClockTimer = null;
function startLiveClock() {
  if (liveClockTimer) return;
  const render = () => {
    const el = $('#liveClock');
    if (!el) return;
    el.textContent = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date()) + ' WIB';
  };
  render();
  liveClockTimer = setInterval(render, 1000);
}
startLiveClock();
