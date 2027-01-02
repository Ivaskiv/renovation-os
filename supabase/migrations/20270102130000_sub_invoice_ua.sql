-- the owner's «фактура №» message names the stage in Ukrainian
do $do$ declare d text; begin
  d := pg_get_functiondef('public.telegram_sc_invoice(bigint,uuid,text,uuid,text)'::regprocedure);
  if position('sc_ms_ua(v_what)' in d) = 0 then d := replace(d, $x$' Kč — ' || v_what$x$, $x$' Kč — ' || public.sc_ms_ua(v_what)$x$); execute d; end if;
end $do$;
