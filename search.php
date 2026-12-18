<?php
require dirname(__DIR__) . '/config.php';
header('Content-Type: application/json; charset=utf-8');
try {
    $q = trim($_GET['q'] ?? ''); $results = [];
    if ($q !== '') {
        $state = blob_call(['action' => 'snapshot']);
        foreach (($state['buckets'] ?? []) as $bucket => $info) {
            foreach (($info['files'] ?? []) as $file) {
                if (stripos($file['name'], $q) !== false) {
                    $results[] = ['bucket' => $bucket, 'path' => trim(($file['folder'] ?? '') . '/' . $file['name'], '/'), 'name' => $file['name'], 'size' => $file['size'], 'uploadedAt' => $file['uploadedAt'] ?? null];
                }
            }
        }
    }
    echo json_encode(['results' => $results], JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) { http_response_code(500); echo json_encode(['error' => $e->getMessage(), 'results' => []]); }
