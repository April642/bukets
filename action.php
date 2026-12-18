<?php
require dirname(__DIR__) . '/config.php';
header('Content-Type: application/json; charset=utf-8');
function reply(bool $ok, string $message, array $extra = []): void {
    echo json_encode(array_merge(['success' => $ok, 'message' => $message], $extra), JSON_UNESCAPED_SLASHES);
    exit;
}
try {
    $action = $_POST['action'] ?? '';
    if ($action === 'create_bucket') {
        $name = strtolower(trim($_POST['name'] ?? ''));
        $r = blob_call(['action' => 'create_bucket', 'name' => $name]);
        reply(true, $r['message'] ?? 'Bucket berhasil dibuat.');
    }
    if ($action === 'create_folder') {
        $r = blob_call(['action' => 'create_folder', 'bucket' => $_POST['bucket'] ?? '', 'folder' => $_POST['folder'] ?? '', 'name' => $_POST['name'] ?? '']);
        reply(true, $r['message'] ?? 'Folder berhasil dibuat.');
    }
    if ($action === 'upload') {
        $bucket = $_POST['bucket'] ?? '';
        if (!isset($_FILES['files'])) reply(false, 'Pilih file terlebih dahulu.');
        $files = $_FILES['files']; $items = []; $errors = []; $totalBytes = 0;
        for ($i = 0; $i < count($files['name']); $i++) {
            if ($files['error'][$i] !== UPLOAD_ERR_OK) { $errors[] = $files['name'][$i] . ': gagal diunggah.'; continue; }
            if ($files['size'][$i] > MAX_UPLOAD_SIZE) { $errors[] = $files['name'][$i] . ': maksimal 4 MB per file.'; continue; }
            $totalBytes += (int)$files['size'][$i];
            if ($totalBytes > MAX_UPLOAD_SIZE) { $errors[] = 'Total ukuran upload dalam satu proses maksimal 4 MB.'; break; }
            $ext = strtolower(pathinfo($files['name'][$i], PATHINFO_EXTENSION));
            if (!in_array($ext, ALLOWED_EXTENSIONS, true)) { $errors[] = $files['name'][$i] . ': format tidak diizinkan.'; continue; }
            $items[] = ['name' => basename($files['name'][$i]), 'tmpPath' => $files['tmp_name'][$i]];
        }
        if (!$items) reply(false, $errors ? implode(' ', $errors) : 'Tidak ada file yang valid.');
        $r = blob_call(['action' => 'upload', 'bucket' => $bucket, 'folder' => $_POST['folder'] ?? '', 'files' => $items]);
        $message = $r['message'] ?? 'Upload berhasil.';
        if ($errors) $message .= ' ' . implode(' ', $errors);
        reply(true, $message, ['uploaded' => $r['uploaded'] ?? [], 'errors' => $errors]);
    }
    if ($action === 'delete_item') {
        $r = blob_call(['action' => 'delete_item', 'bucket' => $_POST['bucket'] ?? '', 'folder' => $_POST['folder'] ?? '', 'name' => $_POST['name'] ?? '', 'isDir' => ($_POST['is_dir'] ?? '0') === '1']);
        reply(true, $r['message'] ?? 'Item berhasil dihapus.');
    }
    if ($action === 'delete_bucket') {
        $r = blob_call(['action' => 'delete_bucket', 'bucket' => $_POST['bucket'] ?? '']);
        reply(true, $r['message'] ?? 'Bucket berhasil dihapus.');
    }
    reply(false, 'Aksi tidak dikenali.');
} catch (Throwable $e) {
    http_response_code(400);
    reply(false, $e->getMessage());
}
