import hashlib, os, re, secrets, subprocess, tempfile, time, sys
from pathlib import Path

base=Path('LOCAL-INFRA/.local/develop-test').resolve()
env=dict(l.split('=',1) for l in (base/'qa.env').read_text(encoding='utf8').splitlines() if '=' in l)
assert env['DB_HOST']=='127.0.0.1' and env['DB_PORT']=='3339' and env['DB_NAME']=='delivery_qa'
baseline=(base/'qa.baseline.sql').read_bytes()
assert hashlib.sha256(baseline).hexdigest()==(base/'qa-baseline.sha256').read_text().strip()
def run(args, data=None, check=True):
    p=subprocess.run(args,input=data,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    if check and p.returncode: raise RuntimeError('Local command failed: '+args[0]+' '+args[1])
    return p
net=run(['docker','network','inspect','delivery-develop-test-net']).stdout
import json
assert json.loads(net)[0]['Internal'] is True
name='delivery-develop-closure-qa'
assert not run(['docker','ps','-aq','--filter','name=^/'+name+'$']).stdout.strip()
started=False
relay=None
services=[]
with tempfile.TemporaryDirectory(dir=base) as tmp:
    secret=Path(tmp)/'root-password'
    secret.write_text(secrets.token_hex(32),encoding='ascii')
    try:
        run(['docker','run','--rm','-d','--pull=never','--name',name,'--network','delivery-develop-test-net','--mount',f'type=bind,source={secret},target=/run/secrets/root_password,readonly','-e','MARIADB_ROOT_PASSWORD_FILE=/run/secrets/root_password','-e','MARIADB_DATABASE=delivery_qa','mariadb:11.4.13'])
        started=True
        cli=['docker','exec','-i',name,'sh','-c','MYSQL_PWD="$(cat /run/secrets/root_password)" exec mariadb -uroot delivery_qa']
        for _ in range(90):
            if run(['docker','exec',name,'sh','-c','MYSQL_PWD=\"$(cat /run/secrets/root_password)\" exec mariadb -h127.0.0.1 -uroot -e \"SELECT 1\"'],check=False).returncode==0: break
            time.sleep(1)
        else: raise RuntimeError('MariaDB readiness failed')
        run(cli,baseline)
        user=env['DB_WRITE_USER']
        assert re.fullmatch(r'[A-Za-z0-9_]+',user)
        password=Path(env['DB_WRITE_PASSWORD_FILE']).read_text().strip().replace("'","''")
        run(cli,("CREATE USER '"+user+"'@'%' IDENTIFIED BY '"+password+"'; GRANT SELECT,INSERT,UPDATE,DELETE ON delivery_qa.* TO '"+user+"'@'%';").encode())
        relay_file=Path(tmp)/'relay.cjs'
        relay_file.write_text((base/'qa-relay.cjs').read_text().replace('delivery-develop-catalog-db',name))
        relay=subprocess.Popen(['node',str(relay_file)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        import socket
        for _ in range(30):
            try:
                with socket.create_connection(('127.0.0.1',3339),timeout=1): pass
                break
            except OSError: time.sleep(1)
        else: raise RuntimeError('Loopback relay unavailable')
        if '--visual' in sys.argv:
            import socket, json
            for port in (3101,5174):
                with socket.socket() as sock:
                    sock.bind(('127.0.0.1',port))
            read_user=env['DB_USER']
            assert re.fullmatch(r'[A-Za-z0-9_]+',read_user)
            if read_user!=user:
                read_password=Path(env['DB_PASSWORD_FILE']).read_text().strip().replace("'","''")
                run(cli,("CREATE USER '"+read_user+"'@'%' IDENTIFIED BY '"+read_password+"'; GRANT SELECT ON delivery_qa.* TO '"+read_user+"'@'%';").encode())
            notes=next(Path('SWITHCS DELIVERY BUSINESS').rglob('INVENTARIO_VISUAL_F08D.md')).read_text(encoding='utf8')
            routes=[re.findall(r'`([^`]+)`',line)[0] for line in notes.splitlines() if line.startswith('|') and '`' in line]
            (base/'closure-routes.json').write_text(json.dumps(routes))
            child_env=os.environ.copy()
            child_env.update(env)
            services.append(subprocess.Popen(['node','dist/main.js'],cwd='ADMIN DELIVERY/DeliveryAdminBackend',env=child_env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL))
            services.append(subprocess.Popen(['node','ADMIN DELIVERY/DeliveryAdminReact/scripts/serve-closure-visual.mjs'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL))
            for port in (3101,5174):
                for _ in range(60):
                    try:
                        with socket.create_connection(('127.0.0.1',port),timeout=1): pass
                        break
                    except OSError: time.sleep(1)
                else: raise RuntimeError('Local visual service did not start')
            visual=run(['node','ADMIN DELIVERY/DeliveryAdminReact/scripts/capture-closure-visual.mjs'],check=False)
            if visual.returncode: raise RuntimeError('Synthetic visual review failed')
            print(visual.stdout.decode().strip())
        result=run(['node','ADMIN DELIVERY/DeliveryAdminBackend/test/order-concurrency.qa.mjs'],check=False)
        if result.returncode:
            err=result.stderr.decode(errors='replace')
            print('Unknown schema field',re.findall(r"Unknown column '([A-Za-z_]+)'",err)[:3])
            print('Missing schema field',re.findall(r"Field '([A-Za-z_]+)' doesn't have a default value",err)[:3])
            print('QA diagnostics',result.stdout.decode().strip()[:500],re.findall(r"(?:code|errno|sqlState):\s*['\"]?([A-Za-z0-9_]+)",err)[:8])
            print('QA error classes',re.findall(r'\b(?:[A-Z_]{4,}|(?:Type|Reference|Syntax|Assertion|Range)?Error)\b',err)[:12])
            print('QA locations',re.findall(r'([\w.-]+\.(?:mjs|js)):(\d+):(\d+)',err)[:5])
            raise RuntimeError('Synthetic concurrency check failed')
        print(result.stdout.decode().strip())
    finally:
        for service in reversed(services):
            service.terminate()
            try: service.wait(timeout=10)
            except subprocess.TimeoutExpired: service.kill()
        if relay is not None:
            relay.terminate()
            relay.wait(timeout=10)
        if started: run(['docker','stop',name],check=False)
