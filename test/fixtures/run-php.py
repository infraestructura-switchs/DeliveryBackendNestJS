"""Execute the read-only PHP reference in a networkless container with an in-memory database."""
from pathlib import Path
import subprocess, json, sys
import os

php = Path(os.environ['CHASQUI_PHP_REFERENCE']).resolve()
fixture=Path(__file__).resolve().parent
role=sys.argv[1] if len(sys.argv)>1 else "3"
empty=sys.argv[2] if len(sys.argv)>2 else "0"
if role not in ("1","2","3","4") or empty not in ("0","1"): raise SystemExit("Invalid fixture")
cmd=["docker","run", '--pull=never',"--rm","--network","none","--read-only","--cap-drop","ALL",
  "--security-opt","no-new-privileges","--tmpfs","/tmp",
  "--mount",f"type=bind,source={php},target=/var/www/html,readonly",
  "--mount",f"type=bind,source={fixture},target=/fixtures,readonly",
  "--mount",f"type=bind,source={fixture/'dbconfig.php'},target=/var/www/html/include/dbconfig.php,readonly",
  "--env",f"FIXTURE_ROLE={role}","--env",f"FIXTURE_EMPTY={empty}","--env","FIXTURE_POLICY=1",
  "--env",f"FIXTURE_SESSION={os.environ.get('FIXTURE_SESSION','1')}",
  "--env",f"FIXTURE_ACTIVE={os.environ.get('FIXTURE_ACTIVE','1')}",
  "--env",f"FIXTURE_DB_ROLE={os.environ.get('FIXTURE_DB_ROLE',role)}",
  "--entrypoint","php","switches-delivery-admin:local","-d","display_errors=0","-d","log_errors=0",
  "-d","session.save_path=/tmp","/fixtures/run.php"]
p=subprocess.run(cmd,capture_output=True,text=True,encoding="utf8")
try: result=json.loads(p.stdout)
except (ValueError,TypeError): raise SystemExit("Fixture execution failed")
print(json.dumps(result,ensure_ascii=False))
if p.returncode: raise SystemExit(1)
