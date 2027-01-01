-- LANG-01: «Нове замовлення» saves the customer's phone and language right away.
-- Only these two columns are added to what the owner may insert; RLS still checks the tenant.
alter table public.projects add constraint projects_customer_contact_len check (customer_contact is null or char_length(customer_contact) <= 300) not valid;
grant insert (customer_contact, client_lang) on public.projects to authenticated;
