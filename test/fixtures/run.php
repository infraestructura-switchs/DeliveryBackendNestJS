<?php
ini_set('display_errors', '0');
ini_set('log_errors', '0');
chdir('/var/www/html');
$_SERVER['SCRIPT_NAME'] = '/rate_city_list.php';
$_SERVER['SCRIPT_FILENAME'] = '/var/www/html/rate_city_list.php';
$_SERVER['PHP_SELF'] = '/rate_city_list.php';
$_SERVER['REQUEST_URI'] = '/rate_city_list.php';
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['HTTP_HOST'] = '127.0.0.1:8080';
$_SERVER['DOCUMENT_ROOT'] = '/var/www/html';
session_start();
$_SESSION = getenv('FIXTURE_SESSION') === '0' ? [] :
    ['admin_id'=>1, 'rol_id'=>(int)(getenv('FIXTURE_ROLE') ?: 1), 'username'=>'fixture', 'lang'=>'es'];
$completed = false;
ob_start();
register_shutdown_function(function() use (&$completed) {
    $html = ob_get_clean();
    if (!$completed) {
        $error = error_get_last();
        echo json_encode(['allowed'=>false, 'fatal'=>in_array($error['type'] ?? 0, [E_ERROR,E_PARSE,E_CORE_ERROR,E_COMPILE_ERROR], true),
          'errorType'=>$error['type'] ?? 0, 'errorFile'=>isset($error['file']) ? basename($error['file']) : null,
          'errorLine'=>$error['line'] ?? 0, 'errorKind'=>isset($error['message']) ?
            (str_contains($error['message'], 'TypeError') ? 'type' : (str_contains($error['message'], 'undefined') ? 'undefined' : 'other')) : null,
          'trace'=>$GLOBALS['fixture_trace'] ?? [], 'queries'=>$GLOBALS['fixture_queries'] ?? []]);
        return;
    }
    $dom = new DOMDocument();
    @$dom->loadHTML('<?xml encoding="UTF-8">'.$html);
    $xpath = new DOMXPath($dom);
    $rows = [];
    foreach ($xpath->query('//table//tbody/tr') as $tr) {
        $cells = [];
        foreach ($xpath->query('./td', $tr) as $td) $cells[] = trim(preg_replace('/\s+/u', ' ', $td->textContent));
        if (count($cells) >= 7) $rows[] = array_slice($cells, 0, 7);
    }
    echo json_encode(['allowed'=>true,'rows'=>$rows,'tables'=>$xpath->query('//table')->length,
      'queryShape'=>$GLOBALS['fixture_rate_shape'] ?? null, 'policy'=>$GLOBALS['fixture_policy'] ?? null], JSON_UNESCAPED_UNICODE);
});
include 'rate_city_list.php';
if (getenv('FIXTURE_POLICY') === '1') {
    foreach ([1,2,3,4] as $id) {
        try {
            $key = ops_admin_role_key($id);
            $pages = ops_role_allowed_pages($id);
            $api = ops_role_allowed_api_pages($id);
            $routes = function($value) use (&$routes) {
                if (is_string($value)) return preg_match('/^[a-z0-9_-]+\.php$/i',$value) ? [$value] : [];
                if (!is_array($value)) return [];
                $out = [];
                foreach ($value as $k=>$v) $out = array_merge($out, $routes($k), $routes($v));
                return array_values(array_unique($out));
            };
            if (is_array($pages) && isset($pages[$key])) $pages = $pages[$key];
            if (is_array($api) && isset($api[$key])) $api = $api[$key];
            $GLOBALS['fixture_policy'][$id] = [
              'key'=>is_string($key) && preg_match('/^[a-z0-9_-]+$/i', $key) ? $key : null,
              'pages'=>$routes($pages), 'api'=>$routes($api), 'home'=>ops_role_home_page($id),
              'requiredParams'=>(new ReflectionFunction('ops_role_allowed_pages'))->getNumberOfRequiredParameters()
            ];
        } catch (Throwable $e) { $GLOBALS['fixture_policy'][$id] = ['unverified'=>true]; }
    }
}
$completed = true;
