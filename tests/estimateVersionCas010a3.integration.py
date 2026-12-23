"""Exercise the actual RPCs against a disposable, network-isolated PostgreSQL container."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess, time, uuid

ROOT = Path(__file__).resolve().parents[1]
NAME = 'estimate-guard-' + uuid.uuid4().hex[:12]
USER = '10000000-0000-0000-0000-000000000001'
TENANT = '20000000-0000-0000-0000-000000000001'
PROJECT = '30000000-0000-0000-0000-000000000001'
OTHER = '20000000-0000-0000-0000-000000000002'
ORIGINAL = (ROOT / 'supabase/migrations/20261115141320_project_working_estimate.sql').read_text()
LIFECYCLE = (ROOT / 'supabase/migrations/20261212200000_project_lifecycle_invoices.sql').read_text()
MIGRATION = next((ROOT / 'supabase/migrations').glob('*_estimate_draft_write_guard.sql')).read_text()
CAS = next((ROOT / 'supabase/migrations').glob('*_estimate_version_cas.sql')).read_text()
REVOKE = next((ROOT / 'supabase/migrations').glob('*_revoke_unversioned_estimate_save.sql')).read_text()

def docker(*args, input_text=None, check=True):
    return subprocess.run(['docker', *args], input=input_text, text=True, capture_output=True, check=check)

def sql(query, check=True):
    result = docker('exec','-i',NAME,'psql','-X','-qAt','-U','postgres','-v','ON_ERROR_STOP=1',input_text=query,check=False)
    if check and result.returncode: raise RuntimeError(result.stderr)
    return result

def auth():
    return f"set role authenticated; select set_config('request.jwt.claim.sub','{USER}',false);"

def setup_project():
    sql(f"delete from public.project_working_estimates; delete from public.project_events; update public.projects set estimate_status='draft', lifecycle_revision=0, estimate_version=1, estimate_sent_at=null, estimate_approved_at=null where id='{PROJECT}';")
    sql(auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',0,'{{\"contractPrice\":\"100\",\"qty\":1}}',1);")

def start_first(query, marker):
    cmd=['docker','exec','-i',NAME,'psql','-X','-qAt','-U','postgres','-v','ON_ERROR_STOP=1']
    proc=subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    proc.stdin.write(f"set application_name='{marker}'; begin; "+auth()+query+" select pg_sleep(4); commit;\n")
    proc.stdin.close()
    for _ in range(100):
        found=sql(f"select count(*) from pg_stat_activity where application_name='{marker}' and wait_event='PgSleep';").stdout.strip()
        if found=='1': return proc
        if proc.poll() is not None: raise AssertionError('first transaction failed: '+proc.stderr.read())
        time.sleep(.05)
    raise AssertionError('transaction did not reach synchronized point')

def wait_for_lock(marker):
    for _ in range(60):
        waiting=sql(f"select count(*) from pg_stat_activity where application_name='{marker}' and wait_event_type='Lock';").stdout.strip()
        if waiting=='1': return
        time.sleep(.04)
    raise AssertionError('second transaction did not wait for a lock')

def finish(proc):
    out=proc.stdout.read(); err=proc.stderr.read(); code=proc.wait(timeout=10)
    assert code == 0, (out,err)

try:
    docker('run','--rm','--name',NAME,'--network','none','--pull','never','-e','POSTGRES_PASSWORD=local-only','-d','postgres:17-alpine')
    for _ in range(100):
        if 'PostgreSQL init process complete' in docker('logs',NAME,check=False).stdout and docker('exec',NAME,'psql','-U','postgres','-c','select 1',check=False).returncode==0: break
        time.sleep(.1)
    else: raise RuntimeError('isolated PostgreSQL unavailable')
    assert docker('inspect','--format','{{.HostConfig.NetworkMode}}',NAME).stdout.strip()=='none'
    sql('''create role anon nologin; create role authenticated nologin; create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.tenants(id uuid primary key);
create table public.tenant_members(tenant_id uuid,user_id uuid,role text);
create table public.projects(id uuid primary key,tenant_id uuid not null,name text not null,estimate_status text,estimate_version integer not null default 1,estimate_sent_at timestamptz,estimate_approved_at timestamptz,work_status text not null default 'not_started',work_started_at timestamptz,work_finished_at timestamptz,lifecycle_revision bigint not null default 0,updated_at timestamptz default now(),unique(tenant_id,id));
create table public.project_events(tenant_id uuid,project_id uuid,kind text,payload jsonb,created_by uuid);
create table public.project_invoices(project_id uuid,status text);
''')
    sql(ORIGINAL)
    begin=LIFECYCLE.index('create or replace function public.project_contract_cents(')
    end=LIFECYCLE.index('-- Issues an invoice.',begin)
    sql(LIFECYCLE[begin:end])
    sql(MIGRATION)
    sql(CAS)
    sql(f"insert into auth.users values ('{USER}'); insert into public.tenants values ('{TENANT}'),('{OTHER}'); insert into public.tenant_members values ('{TENANT}','{USER}','OWNER'); insert into public.projects(id,tenant_id,name,estimate_status) values ('{PROJECT}','{TENANT}','test','draft');")
    setup_project()
    # Full matrix, asserting database state and revision on both rejected insert and update.
    for status in ('sent','approved','unknown',None):
        val='null' if status is None else "'"+status+"'"
        sql(f"update public.projects set estimate_status={val} where id='{PROJECT}';")
        q=auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',1,'{{\"contractPrice\":\"999\"}}',1);"
        result=sql(q,check=False); assert result.returncode!=0 and 'Working estimate is read-only' in result.stderr, (status,result.stderr)
        assert sql(f"select revision||':'||(document->>'contractPrice') from public.project_working_estimates where project_id='{PROJECT}';").stdout.strip()=='1:100'
        sql(f"delete from public.project_working_estimates where project_id='{PROJECT}';")
        result=sql(auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',0,'{{}}',1);",check=False)
        assert result.returncode!=0 and 'Working estimate is read-only' in result.stderr
        assert sql(f"select count(*) from public.project_working_estimates where project_id='{PROJECT}';").stdout.strip()=='0'
        setup_project()
    result=sql(auth()+f"select * from public.save_project_working_estimate('{OTHER}','{PROJECT}',1,'{{}}',1);",check=False)
    assert result.returncode!=0 and 'Not authorized' in result.stderr
    result=sql(auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',8,'{{}}',1);",check=False)
    assert result.returncode!=0 and 'revision conflict' in result.stderr
    assert sql(f"select revision||':'||(document->>'contractPrice') from public.project_working_estimates where project_id='{PROJECT}';").stdout.strip()=='1:100'
    # A save from version 1 cannot alter version 2 after send and reopen, even with the same document revision.
    sql(auth()+f"select public.set_project_lifecycle('{TENANT}','{PROJECT}','send',0);")
    sql(auth()+f"select public.set_project_lifecycle('{TENANT}','{PROJECT}','reopen',1);")
    stale=sql(auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',1,'{{\"contractPrice\":\"999\"}}',1);",check=False)
    assert stale.returncode!=0 and 'Estimate version conflict' in stale.stderr, stale.stderr
    assert sql(f"select p.estimate_status||':'||p.estimate_version||':'||w.revision||':'||(w.document->>'contractPrice') from public.projects p join public.project_working_estimates w on w.project_id=p.id where p.id='{PROJECT}';").stdout.strip()=='draft:2:1:100'
    current=sql(auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',1,'{{\"contractPrice\":\"250\"}}',2);")
    assert current.returncode==0
    # The 4-argument signature stayed callable during the deploy window (dropped below by the follow-up migration),
    # but it still refuses a non-draft estimate.
    sql(auth()+f"select public.set_project_lifecycle('{TENANT}','{PROJECT}','send',2);")
    old=sql(auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',2,'{{}}');",check=False)
    assert old.returncode!=0 and 'read-only' in old.stderr, old.stderr
    # After the follow-up migration the unversioned signature no longer exists.
    sql(REVOKE)
    gone=sql(auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',2,'{{}}');",check=False)
    assert gone.returncode!=0 and 'does not exist' in gone.stderr, gone.stderr
    setup_project()
    # A queued save from version 1 waits behind reopen and must fail after the lock is released.
    sql(auth()+f"select public.set_project_lifecycle('{TENANT}','{PROJECT}','send',0);")
    first=start_first(f"select public.set_project_lifecycle('{TENANT}','{PROJECT}','reopen',1);",'reopen_first')
    with ThreadPoolExecutor(max_workers=1) as pool:
        second=pool.submit(sql,"set application_name='stale_queued'; "+auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',1,'{{\"contractPrice\":\"333\"}}',1);",False)
        wait_for_lock('stale_queued'); finish(first); res=second.result(timeout=10)
    assert res.returncode!=0 and 'Estimate version conflict' in res.stderr, res.stderr
    assert sql(f"select p.estimate_status||':'||p.estimate_version||':'||w.revision||':'||(w.document->>'contractPrice') from public.projects p join public.project_working_estimates w on w.project_id=p.id where p.id='{PROJECT}';").stdout.strip()=='draft:2:1:100'
    setup_project()
    # save first: send waits for the save's project lock, then sees the saved value.
    first=start_first(f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',1,'{{\"contractPrice\":\"200\"}}',1);",'save_first')
    with ThreadPoolExecutor(max_workers=1) as pool:
        second=pool.submit(sql,"set application_name='send_second'; "+auth()+f"select public.set_project_lifecycle('{TENANT}','{PROJECT}','send',0);")
        wait_for_lock('send_second'); assert not second.done()
        finish(first); second.result(timeout=10)
    assert sql(f"select p.estimate_status||':'||w.revision||':'||(w.document->>'contractPrice') from public.projects p join public.project_working_estimates w on w.project_id=p.id where p.id='{PROJECT}';").stdout.strip()=='sent:2:200'
    # send first: save waits then sees sent and fails without touching the document.
    setup_project()
    first=start_first(f"select public.set_project_lifecycle('{TENANT}','{PROJECT}','send',0);",'send_first')
    with ThreadPoolExecutor(max_workers=1) as pool:
        second=pool.submit(sql,"set application_name='save_second'; "+auth()+f"select * from public.save_project_working_estimate('{TENANT}','{PROJECT}',1,'{{\"contractPrice\":\"300\"}}',1);",False)
        wait_for_lock('save_second'); assert not second.done()
        finish(first); res=second.result(timeout=10)
    assert res.returncode!=0 and 'Working estimate is read-only' in res.stderr, res.stderr
    assert sql(f"select p.estimate_status||':'||w.revision||':'||(w.document->>'contractPrice') from public.projects p join public.project_working_estimates w on w.project_id=p.id where p.id='{PROJECT}';").stdout.strip()=='sent:1:100'
    print('PASS: version CAS, stale save after reopen, blocked legacy RPC, guard matrix, and concurrent lock orders')
finally:
    docker('stop',NAME,check=False)
