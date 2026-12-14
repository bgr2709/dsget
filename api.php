<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function fail(int $status, string $message): never {
    http_response_code($status);
    echo json_encode(['success' => false, 'error' => ['code' => $status], 'message' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

// Le relais n'accepte que les requêtes provenant du site DSGet.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && $origin !== 'https://nowherebelleville.synology.me') {
    fail(403, 'Origine refusée.');
}

$endpoint = $_GET['endpoint'] ?? '';
$allowed = ['auth.cgi', 'DownloadStation/task.cgi', 'entry.cgi'];
if (!in_array($endpoint, $allowed, true)) {
    fail(400, 'API non autorisée.');
}

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if (!in_array($method, ['GET', 'POST'], true)) {
    fail(405, 'Méthode non autorisée.');
}

// Destination fixe : aucune URL fournie par le navigateur n'est utilisée.
$url = 'http://127.0.0.1:5000/webapi/' . $endpoint;
$query = $_GET;
unset($query['endpoint']);

if ($method === 'GET' && $query) {
    $url .= '?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
}

$ch = curl_init($url);
$options = [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 8,
    CURLOPT_TIMEOUT => 60,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_PROTOCOLS => CURLPROTO_HTTP,
];

if ($method === 'POST') {
    if (!empty($_FILES)) {
        $fields = $_POST;
        foreach ($_FILES as $name => $file) {
            if (is_array($file['error'])) {
                fail(400, 'Envoi de plusieurs fichiers non pris en charge.');
            }
            if ($file['error'] !== UPLOAD_ERR_OK) {
                fail(400, 'Échec de réception du fichier (code ' . $file['error'] . ').');
            }
            $fields[$name] = new CURLFile($file['tmp_name'], $file['type'] ?: 'application/octet-stream', $file['name']);
        }
        $options[CURLOPT_POST] = true;
        $options[CURLOPT_POSTFIELDS] = $fields;
    } else {
        $raw = file_get_contents('php://input');
        $options[CURLOPT_POST] = true;
        $options[CURLOPT_POSTFIELDS] = $raw;
        $options[CURLOPT_HTTPHEADER] = ['Content-Type: application/x-www-form-urlencoded'];
    }
}

curl_setopt_array($ch, $options);
$response = curl_exec($ch);
$error = curl_error($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($response === false) {
    fail(502, 'Communication avec DSM impossible : ' . $error);
}
http_response_code($status ?: 502);
echo $response;
