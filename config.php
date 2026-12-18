<?php
const APP_NAME = 'EduBucket Storage';
const MAX_UPLOAD_SIZE = 4 * 1024 * 1024; // batas aman di bawah limit request Vercel 4.5 MB
const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'jpg', 'jpeg'];

function blob_call(array $payload): array {
    $descriptors = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $process = proc_open(['node', __DIR__ . '/blob-store.mjs'], $descriptors, $pipes, __DIR__);
    if (!is_resource($process)) throw new RuntimeException('Tidak dapat menjalankan penghubung Vercel Blob.');
    fwrite($pipes[0], json_encode($payload, JSON_UNESCAPED_SLASHES));
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]); fclose($pipes[1]);
    $stderr = stream_get_contents($pipes[2]); fclose($pipes[2]);
    $exit = proc_close($process);
    $result = json_decode($stdout, true);
    if (!is_array($result) || empty($result['success'])) {
        $message = is_array($result) ? ($result['message'] ?? 'Operasi penyimpanan cloud gagal.') : 'Respons penyimpanan cloud tidak valid.';
        if ($stderr && getenv('APP_DEBUG') === '1') $message .= ' ' . $stderr;
        throw new RuntimeException($message);
    }
    return $result['data'] ?? [];
}
function clean_path(string $path): string {
    $path = trim(str_replace('\\', '/', $path), '/');
    if ($path === '') return '';
    $parts = explode('/', $path);
    foreach ($parts as $part) if ($part === '' || $part === '.' || $part === '..') throw new RuntimeException('Lokasi folder tidak valid.');
    return implode('/', $parts);
}
function valid_bucket_name(string $bucket): bool {
    return (bool)preg_match('/^bucket-[a-z0-9-]{2,40}$/', $bucket);
}
function state_bucket(array $state, string $bucket): ?array {
    return $state['buckets'][$bucket] ?? null;
}
function human_size($bytes): string {
    if ($bytes < 1024) return $bytes . ' B';
    if ($bytes < 1048576) return round($bytes / 1024, 1) . ' KB';
    if ($bytes < 1073741824) return round($bytes / 1048576, 1) . ' MB';
    return round($bytes / 1073741824, 2) . ' GB';
}
