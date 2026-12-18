<?php
require dirname(__DIR__) . '/config.php';
try {
    $bucket = $_GET['bucket'] ?? '';
    $path = clean_path($_GET['path'] ?? '');
    $state = blob_call(['action' => 'snapshot']);
    $info = $state['buckets'][$bucket] ?? null;
    if (!$info) { http_response_code(404); exit('Bucket tidak ditemukan.'); }
    $folder = trim(dirname($path), '.');
    $name = basename($path);
    foreach (($info['files'] ?? []) as $file) {
        if (($file['folder'] ?? '') === $folder && $file['name'] === $name) {
            header('Cache-Control: no-store');
            header('Location: ' . ($file['downloadUrl'] ?? $file['url']), true, 302);
            exit;
        }
    }
    http_response_code(404); exit('File tidak ditemukan.');
} catch (Throwable $e) { http_response_code(500); exit('Gagal mengambil file: ' . htmlspecialchars($e->getMessage())); }
