-- «здав етап» to the owner names the stage in Ukrainian (sc_ms_ua), like the accepted/returned messages.
do $do$ declare d text; begin
  d := pg_get_functiondef('public.telegram_sc_submit(bigint,uuid)'::regprocedure);
  if position('sc_ms_ua(x.title)' in d) = 0 then d := replace(d, '|| x.title ||', '|| public.sc_ms_ua(x.title) ||'); execute d; end if;
end $do$;
