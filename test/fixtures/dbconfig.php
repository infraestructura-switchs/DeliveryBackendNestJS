<?php
// In-memory fixture. This file is mounted over the configuration only in a networkless test container.
if (!class_exists('FixtureResult', false)) {
class FixtureResult {
    public int $num_rows;
    private array $rows;
    private int $index = 0;
    public function __construct(array $rows) { $this->rows = array_values($rows); $this->num_rows = count($rows); }
    public function fetch_assoc() { return $this->rows[$this->index++] ?? null; }
    public function fetch_row() { $row = $this->fetch_assoc(); return $row === null ? null : array_values($row); }
    public function free() {}
}
class FixtureConnection {
    public function query($sql) {
        $sql = trim($sql);
        $GLOBALS['fixture_queries'][] = preg_match('/\bFROM\s+`?([a-z_]+)`?/i', $sql, $m) ? strtolower($m[1]) : 'other';
        if (!preg_match('/^(SELECT|SHOW|DESCRIBE)\b/i', $sql)) throw new RuntimeException('Read only fixture');
        if (preg_match('/^SHOW\s+(?:FULL\s+)?COLUMNS\b/i', $sql)) return new FixtureResult([['Field'=>'status']]);
        if (preg_match('/\bFROM\s+`?admin`?\b/i', $sql)) {
            $role = (int)(getenv('FIXTURE_DB_ROLE') ?: (getenv('FIXTURE_ROLE') ?: 1));
            $active = getenv('FIXTURE_ACTIVE') === '0' ? 0 : 1;
            return new FixtureResult([['id'=>1,'admin_id'=>1,'rol_id'=>$role,'status'=>$active,'username'=>'fixture']]);
        }
        if (preg_match('/\bFROM\s+`?rate_city`?\b/i', $sql)) {
            $GLOBALS['fixture_rate_shape'] = [
              'cityFilter'=>preg_match('/\b(?:WHERE|AND)\s+(?:\w+\.)?city_id\s*(?:=|IN\b)/i',$sql) === 1,
              'recordFilter'=>preg_match('/\b(?:WHERE|AND)\s+(?:\w+\.)?rate_city_id\s*=/i',$sql) === 1,
              'leftJoin'=>preg_match('/\bLEFT\s+JOIN\s+`?city`?\b/i',$sql) === 1,
              'ordered'=>preg_match('/\bORDER\s+BY\s+(?:\w+\.)?rate_city_id\s+ASC/i',$sql) === 1
            ];
            $rows = getenv('FIXTURE_EMPTY') === '1' ? [] : json_decode(file_get_contents('/fixtures/rows.json'), true);
            return new FixtureResult($rows);
        }
        return new FixtureResult([]);
    }
    public function set_charset($charset) { return true; }
}
}
$con = new FixtureConnection();
$fetch_main = [];
