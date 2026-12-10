"""Isolated Docker/PostgreSQL integration test; never connects to hosted Supabase."""
from pathlib import Path
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
container = 'renovation-catalog08-' + uuid.uuid4().hex[:12]
base = ['docker', 'exec', '-i', container, 'psql', '-X', '-qAt', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1']

def run(sql):
    return subprocess.run(base, input=sql, text=True, capture_output=True, check=True).stdout.strip()

def file(path):
    run((ROOT / path).read_text())

try:
    subprocess.run(['docker', 'run', '-d', '--name', container, '-e', 'POSTGRES_PASSWORD=local-only', 'postgres:17-alpine'], check=True, capture_output=True)
    for _ in range(100):
        if 'PostgreSQL init process complete' in subprocess.run(['docker', 'logs', container], capture_output=True, text=True).stdout and subprocess.run(base + ['-c', 'select 1'], capture_output=True).returncode == 0:
            break
        time.sleep(.1)
    else:
        raise RuntimeError('isolated PostgreSQL did not start')
    file('supabase/tests/tenant_work_name_dictionary_fixture.sql')
    run("insert into public.project_source_imports values ('40000000-0000-0000-0000-000000000001', '{\"source\":\"preserved\"}'); insert into public.project_working_estimates values ('40000000-0000-0000-0000-000000000001', '{\"rows\":[{\"unit\":\"m\",\"quantity\":\"2\",\"price\":\"5\",\"section\":\"A\"}]}', 7);")
    file('supabase/migrations/20261126133100_tenant_estimate_work_catalog.sql')
    file('supabase/migrations/20261126150017_estimate_work_catalog_system.sql')
    assert run("select count(*) || ':' || count(distinct id) from public.system_estimate_work_items") == '8:8'
    assert run("select count(*) from public.system_estimate_work_items where id='73fa64ec-e421-44df-9931-6d084edc83a6' and source='byt Cakovice · B6/E6'") == '1'
    assert run("select source_payload from public.project_source_imports") == '{"source": "preserved"}'
    assert run("select revision || ':' || (document->'rows'->0->>'unit') || ':' || (document->'rows'->0->>'quantity') || ':' || (document->'rows'->0->>'price') || ':' || (document->'rows'->0->>'section') from public.project_working_estimates") == '7:m:2:5:A'
    file('supabase/tests/tenant_estimate_work_items.sql')
    run("grant usage on schema auth to authenticated; insert into auth.users values ('10000000-0000-0000-0000-000000000002'); insert into public.tenants values ('20000000-0000-0000-0000-000000000002'); insert into public.tenant_members values ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','OWNER');")
    assert run("begin; set local role authenticated; set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002'; select count(*) from public.estimate_work_catalog; rollback;") == '8'
    assert run("begin; set local role anon; select count(*) from public.system_estimate_work_items; rollback;") == '8'
    conflict = subprocess.run(base, input="begin; set local role authenticated; set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002'; insert into public.tenant_estimate_work_items(id,tenant_id,name) values ('73fa64ec-e421-44df-9931-6d084edc83a6','20000000-0000-0000-0000-000000000002','collision'); commit;", text=True, capture_output=True)
    assert conflict.returncode != 0 and 'catalog id already reserved' in conflict.stderr
    denied = subprocess.run(base, input="set role anon; select * from public.estimate_work_catalog;", text=True, capture_output=True)
    assert denied.returncode != 0

    run("grant usage on schema auth to authenticated; insert into auth.users values ('10000000-0000-0000-0000-000000000001'); insert into public.tenants values ('20000000-0000-0000-0000-000000000001'); insert into public.tenant_members values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','OWNER');")
    setup = "begin; set local role authenticated; set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001'; "
    call = "select id from public.create_tenant_estimate_work_item('20000000-0000-0000-0000-000000000001','Concurrent','30000000-0000-0000-0000-000000000001'); "
    a = subprocess.Popen(base, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    a.stdin.write(setup + call + "select pg_sleep(3); commit;\n"); a.stdin.close()
    # Wait until the first transaction holds the inserted key before issuing its retry.
    for _ in range(100):
        if run("select count(*) from pg_stat_activity where wait_event='PgSleep'") == '1':
            break
        time.sleep(.02)
    else:
        raise AssertionError('first transaction did not reach sleep')
    b = subprocess.Popen(base, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    b.stdin.write(setup + call + 'commit;\n'); b.stdin.close()
    for _ in range(100):
        if run("select count(*) from pg_stat_activity where wait_event_type='Lock' and query like '%create_tenant_estimate_work_item%'") == '1':
            break
        time.sleep(.02)
    else:
        raise AssertionError('retry did not wait for concurrent insert')
    out_a, err_a = a.stdout.read().strip(), a.stderr.read(); a.wait()
    out_b, err_b = b.stdout.read().strip(), b.stderr.read(); b.wait()
    assert a.returncode == b.returncode == 0, (err_a, err_b)
    assert out_a == out_b and out_a, (out_a, out_b)
    assert run("select count(*) from public.tenant_estimate_work_items where creation_key='30000000-0000-0000-0000-000000000001'") == '1'
    assert run("begin; set local role authenticated; set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001'; select count(*) from public.estimate_work_catalog; rollback;") == '9'
    assert run("begin; set local role authenticated; set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002'; select count(*) from public.estimate_work_catalog; rollback;") == '8'
    print('PASS: SQL RLS, same-name records, retries, concurrent retry and existing estimate preservation')
finally:
    subprocess.run(['docker', 'rm', '-f', container], capture_output=True)
