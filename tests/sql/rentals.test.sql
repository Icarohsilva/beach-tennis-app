-- Fase 2A: adicional de quadras (Task 1). Tarefas seguintes acrescentam blocos abaixo.
insert into organizations(id) values ('a0000000-0000-0000-0000-0000000000a1');
insert into platform_subscriptions(organization_id, status) values ('a0000000-0000-0000-0000-0000000000a1', 'active');
do $$ begin
  assert (select courts_addon_status from platform_subscriptions) = 'none';
  insert into platform_admin_audit_log(action) values ('grant_courts_addon'), ('revoke_courts_addon'), ('delete_org');
  begin
    update platform_subscriptions set courts_addon_status = 'gratis';
    assert false, 'status inválido deveria ser recusado';
  exception when check_violation then null; end;
end $$;

-- Task 2: preço por faixa, configuração de aluguel por espaço e cupom
insert into organizations(id) values ('a0000000-0000-0000-0000-0000000000a2');
do $$
declare
  org uuid := 'a0000000-0000-0000-0000-0000000000a1';
  outra_org uuid := 'a0000000-0000-0000-0000-0000000000a2';
  s1 uuid;
begin
  select id into s1 from spaces where organization_id = org and number = 1;
  -- espaço da fase 1 nasce sem aluguel, com as durações padrão
  assert (select rental_enabled from spaces where id = s1) = false;
  assert (select rental_durations from spaces where id = s1) = '{60,90,120}';
  assert (select rental_step_minutes from spaces where id = s1) = 30;
  assert (select rental_payment_timing from spaces where id = s1) = 'on_booking';
  begin update spaces set rental_durations = '{45}' where id = s1; assert false;
  exception when check_violation then null; end;
  begin update spaces set rental_durations = '{}' where id = s1; assert false;
  exception when check_violation then null; end;
  begin update spaces set rental_step_minutes = 45 where id = s1; assert false;
  exception when check_violation then null; end;

  -- troca atômica: sobreposição recusa e mantém as faixas antigas
  perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"22:00","price_per_hour_cents":12000}]');
  begin
    perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"20:00","price_per_hour_cents":1},{"day_of_week":1,"start_time":"19:00","end_time":"21:00","price_per_hour_cents":1}]');
    assert false;
  exception when raise_exception then assert sqlerrm like '%PRICE_OVERLAP%'; end;
  assert (select count(*) from space_prices where space_id = s1) = 1;
  -- faixa colada e fim do dia 24:00
  perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"20:00","price_per_hour_cents":1},{"day_of_week":1,"start_time":"20:00","end_time":"24:00","price_per_hour_cents":2}]');
  assert (select count(*) from space_prices where space_id = s1) = 2;
  assert (select max(end_time) from space_prices where space_id = s1) = '24:00'::time;
  -- espaço de outra academia é recusado
  begin perform replace_space_prices(outra_org, s1, '[]'); assert false;
  exception when raise_exception then null; end;
  -- lista vazia limpa as faixas
  perform replace_space_prices(org, s1, '[]');
  assert (select count(*) from space_prices where space_id = s1) = 0;
  -- preço zero e fim antes do início são recusados pelo check
  begin insert into space_prices(organization_id, space_id, day_of_week, start_time, end_time, price_per_hour_cents) values (org, s1, 1, '10:00', '09:00', 100); assert false;
  exception when check_violation then null; end;
  begin insert into space_prices(organization_id, space_id, day_of_week, start_time, end_time, price_per_hour_cents) values (org, s1, 1, '10:00', '11:00', 0); assert false;
  exception when check_violation then null; end;

  -- cupom: código único por academia
  insert into rental_coupons(organization_id, code, kind, value) values (org, 'VERAO10', 'percent', 10);
  begin insert into rental_coupons(organization_id, code, kind, value) values (org, 'VERAO10', 'fixed', 500); assert false;
  exception when unique_violation then null; end;
  insert into rental_coupons(organization_id, code, kind, value) values (outra_org, 'VERAO10', 'fixed', 500);
  begin insert into rental_coupons(organization_id, code, kind, value) values (org, 'GRANDE', 'percent', 101); assert false;
  exception when check_violation then null; end;
  assert (select uses from rental_coupons where organization_id = org and code = 'VERAO10') = 0;
  assert (select is_active from rental_coupons where organization_id = org and code = 'VERAO10');

  -- RLS ligada, sem policy de escrita
  assert (select relrowsecurity from pg_class where relname = 'space_prices');
  assert (select relrowsecurity from pg_class where relname = 'rental_coupons');
  assert (select count(*) from pg_policies where tablename in ('space_prices','rental_coupons') and cmd <> 'SELECT') = 0;
  assert (select count(*) from pg_policies where tablename in ('space_prices','rental_coupons') and cmd = 'SELECT') = 2;
  -- replace_space_prices não é executável por authenticated/anon
  assert not has_function_privilege('authenticated', 'replace_space_prices(uuid,uuid,jsonb)', 'execute') or not exists (select 1 from pg_roles where rolname='authenticated');
end $$;

-- Task 3: reserva atômica (book_rental_atomic), ocupação por trigger e expiração do hold
insert into profiles(id) values ('a0000000-0000-0000-0000-0000000000f1'),  -- aluno
                                ('a0000000-0000-0000-0000-0000000000f2'),  -- outro usuário
                                ('a0000000-0000-0000-0000-0000000000f3');  -- admin
insert into memberships(user_id, organization_id, role)
  values ('a0000000-0000-0000-0000-0000000000f3', 'a0000000-0000-0000-0000-0000000000a1', 'admin');
insert into spaces(organization_id, number, name)
  values ('a0000000-0000-0000-0000-0000000000a1', 3, 'Espaço 3');

-- Atalho do teste: aluguel online pago pelo Mercado Pago; com `hold` vira `holding`.
create function book(
  p_space uuid, p_date date, p_start time, p_end time,
  hold timestamptz default null, coupon uuid default null, wallet int default 0,
  booker uuid default null, base int default 10000
) returns uuid language sql as $$
  select book_rental_atomic(
    'a0000000-0000-0000-0000-0000000000a1', p_space, p_date, p_start, p_end,
    'online', case when hold is null then 'confirmed' else 'holding' end,
    booker, 'Cliente', '(11) 99999-0000',
    base, case when coupon is null then 0 else 1000 end,
    case when coupon is null then null else 'coupon' end, null,
    coupon, wallet, 'mercadopago', 'pending', null, hold, booker)
$$;

do $$
declare
  org uuid := 'a0000000-0000-0000-0000-0000000000a1';
  outra_org uuid := 'a0000000-0000-0000-0000-0000000000a2';
  aluno uuid := 'a0000000-0000-0000-0000-0000000000f1';
  s1 uuid; s2 uuid; s3 uuid; cupom uuid;
  v1 uuid; v3 uuid; v4 uuid; v5 uuid; v6 uuid;
begin
  select id into s1 from spaces where organization_id = org and number = 1;
  select id into s2 from spaces where organization_id = org and number = 2;
  select id into s3 from spaces where organization_id = org and number = 3;
  select id into cupom from rental_coupons where organization_id = org and code = 'VERAO10';

  -- reserva entra e ocupa, com prazo
  v1 := book(s1, '2026-12-14', '18:00', '19:00', hold := now() + interval '30 min');
  assert (select status from rentals where id = v1) = 'holding';
  assert (select total_cents from rentals where id = v1) = 10000;
  assert (select expires_at is not null from space_occupancies where source_id = v1 and source_type = 'rental');
  assert not (select forced from space_occupancies where source_id = v1 and source_type = 'rental');

  -- termina à meia-noite: ocupa até 00:00 do dia seguinte
  perform book(s1, '2026-12-14', '23:00', '24:00', hold := null);
  assert exists (select 1 from space_occupancies where space_id = s1
                   and period = occupancy_period('2026-12-14', '23:00', '24:00')
                   and expires_at is null);

  -- holding sem prazo é recusado
  begin
    perform book_rental_atomic(org, s1, '2026-12-20', '10:00', '11:00', 'online', 'holding',
      null, 'Cliente', null, 10000, 0, null, null, null, 0, 'mercadopago', 'pending', null, null, null);
    assert false, 'holding sem prazo deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%INVALID_HOLD%', sqlerrm; end;

  -- período invertido é recusado
  begin
    perform book_rental_atomic(org, s1, '2026-12-20', '11:00', '10:00', 'counter', 'confirmed',
      null, 'Cliente', null, 10000, 0, null, null, null, 0, 'on_site', 'pending', null, null, null);
    assert false, 'período inválido deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%INVALID_PERIOD%', sqlerrm; end;

  -- clique simultâneo: o segundo perde
  begin
    perform book(s1, '2026-12-14', '18:30', '19:30', hold := now() + interval '30 min');
    assert false, 'sobreposição deveria dar SLOT_TAKEN';
  exception when raise_exception then assert sqlerrm like '%SLOT_TAKEN%', sqlerrm; end;

  -- encostar não é sobrepor
  perform book(s1, '2026-12-14', '19:00', '20:00', hold := null);

  -- ocupação FORÇADA também barra o aluguel
  perform put_occupancy(org, s2, occupancy_period('2026-12-14', '18:00', '19:00'), 'block', gen_random_uuid(), true);
  begin
    perform book(s2, '2026-12-14', '18:00', '19:00', hold := null);
    assert false, 'ocupação forçada deveria barrar';
  exception when raise_exception then assert sqlerrm like '%SLOT_TAKEN%', sqlerrm; end;

  -- hold vencido e não varrido: o próximo derruba e entra
  update rentals set hold_until = now() - interval '1 min' where id = v1;
  assert (select expires_at from space_occupancies where source_id = v1) = now() - interval '1 min';
  v3 := book(s1, '2026-12-14', '18:00', '19:00', hold := null);
  assert (select status from rentals where id = v1) = 'expired';
  assert not exists (select 1 from space_occupancies where source_id = v1);
  assert exists (select 1 from space_occupancies where source_id = v3 and expires_at is null);

  -- cupom no limite: o segundo uso é recusado e a reserva não entra
  update rental_coupons set max_uses = 1, uses = 0 where code = 'VERAO10';
  v5 := book(s3, '2026-12-14', '08:00', '09:00', coupon := cupom, hold := now() + interval '30 min');
  assert (select uses from rental_coupons where id = cupom) = 1;
  assert (select total_cents from rentals where id = v5) = 9000;
  begin
    perform book(s3, '2026-12-14', '09:00', '10:00', coupon := cupom);
    assert false, 'cupom esgotado deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%COUPON_EXHAUSTED%', sqlerrm; end;
  assert not exists (select 1 from rentals where space_id = s3 and start_time = '09:00');
  -- cupom de OUTRA academia não é consumido
  begin
    perform book(s3, '2026-12-14', '10:00', '11:00',
      coupon := (select id from rental_coupons where organization_id = outra_org and code = 'VERAO10'));
    assert false, 'cupom de outra academia deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%COUPON_EXHAUSTED%', sqlerrm; end;
  -- SLOT_TAKEN não gasta o cupom (desfaz junto)
  update rental_coupons set max_uses = null where id = cupom;
  begin
    perform book(s3, '2026-12-14', '08:30', '09:30', coupon := cupom);
    assert false;
  exception when raise_exception then assert sqlerrm like '%SLOT_TAKEN%', sqlerrm; end;
  assert (select uses from rental_coupons where id = cupom) = 1;
  -- hold com cupom que vence devolve o uso
  update rentals set hold_until = now() - interval '1 s' where id = v5;
  assert expire_rental_holds(org) = 1;
  assert (select uses from rental_coupons where id = cupom) = 0;
  assert (select status from rentals where id = v5) = 'expired';

  -- ocupação vencida que a varredura não alcança (presa por outra transação, simulada com
  -- uma linha de prazo vencido que não é aluguel): a checagem a ignora, a EXCLUDE não, e a
  -- exclusion_violation do trigger vira SLOT_TAKEN sem gastar o cupom
  insert into space_occupancies(organization_id, space_id, period, source_type, source_id, expires_at)
    values (org, s3, occupancy_period('2026-12-14', '12:00', '13:00'), 'event', gen_random_uuid(), now() - interval '1 min');
  begin
    perform book(s3, '2026-12-14', '12:00', '13:00', coupon := cupom);
    assert false, 'exclusion_violation deveria virar SLOT_TAKEN';
  exception when raise_exception then assert sqlerrm like '%SLOT_TAKEN%', sqlerrm; end;
  assert (select uses from rental_coupons where id = cupom) = 0;

  -- carteira: debita na reserva, devolve no vencimento (uma vez só)
  insert into wallets(organization_id, student_id, balance_cents) values (org, aluno, 3000);
  v4 := book(s3, '2026-12-15', '08:00', '09:00', wallet := 2000, booker := aluno, hold := now() - interval '1 s');
  assert (select balance_cents from wallets where student_id = aluno) = 1000;
  assert (select wallet_cents from rentals where id = v4) = 2000;
  assert exists (select 1 from wallet_transactions where source_id = v4 and source_table = 'rentals'
                   and amount_cents = -2000 and reason = 'rental_booking');
  assert expire_rental_holds(org) >= 1;
  assert expire_rental_holds(org) = 0;
  assert (select balance_cents from wallets where student_id = aluno) = 3000;
  assert exists (select 1 from wallet_transactions where source_id = v4 and source_table = 'rentals:reversal'
                   and amount_cents = 2000);
  -- escopo: expirar por espaço não toca outro espaço
  v6 := book(s3, '2026-12-17', '08:00', '09:00', hold := now() - interval '1 s');
  assert expire_rental_holds(org, s1) = 0;
  assert (select status from rentals where id = v6) = 'holding';
  assert expire_rental_holds(outra_org) = 0;
  assert expire_rental_holds() = 1;

  -- saldo insuficiente desfaz a reserva inteira
  begin
    perform book(s3, '2026-12-16', '08:00', '09:00', wallet := 99999, booker := aluno, base := 200000);
    assert false, 'saldo insuficiente deveria desfazer';
  exception when raise_exception then assert sqlerrm like '%INSUFFICIENT_BALANCE%', sqlerrm; end;
  assert not exists (select 1 from rentals where date = '2026-12-16');
  assert not exists (select 1 from space_occupancies where space_id = s3
                       and period && occupancy_period('2026-12-16', '08:00', '09:00'));

  -- baixa já na criação (balcão pago): grava quando e quem
  v6 := book_rental_atomic(org, s2, '2026-12-18', '10:00', '11:00', 'counter', 'confirmed',
    null, 'Balcão', null, 8000, 800, 'admin', 'cliente fiel', null, 0, 'on_site', 'paid', 'pix', null,
    'a0000000-0000-0000-0000-0000000000f3');
  assert (select paid_at is not null and paid_by = 'a0000000-0000-0000-0000-0000000000f3'
            and paid_method = 'pix' and total_cents = 7200 from rentals where id = v6);
  -- forma de pagamento sem baixa é recusada
  begin
    perform book_rental_atomic(org, s2, '2026-12-18', '12:00', '13:00', 'counter', 'confirmed',
      null, 'Balcão', null, 8000, 0, null, null, null, 0, 'on_site', 'pending', 'pix', null, null);
    assert false, 'paid_method sem pago deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%INVALID_PAYMENT%', sqlerrm; end;

  -- confirmar o hold tira o prazo da ocupação
  v6 := book(s2, '2026-12-19', '08:00', '09:00', hold := now() + interval '1 h');
  update rentals set status = 'confirmed', hold_until = null where id = v6;
  assert (select expires_at from space_occupancies where source_id = v6) is null;

  -- cancelar libera; mover é recusado
  update rentals set status = 'cancelled' where id = v3;
  assert not exists (select 1 from space_occupancies where source_id = v3);
  begin
    update rentals set start_time = '20:00', end_time = '21:00' where id = v6;
    assert false, 'mover deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%RENTAL_SLOT_IMMUTABLE%', sqlerrm; end;
  begin
    update rentals set space_id = s1 where id = v6;
    assert false, 'trocar de espaço deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%RENTAL_SLOT_IMMUTABLE%', sqlerrm; end;

  -- espaço de outra academia, ou inativo
  begin
    perform book_rental_atomic(outra_org, s1, '2026-12-20', '10:00', '11:00', 'online', 'confirmed',
      null, 'Cliente', null, 10000, 0, null, null, null, 0, 'mercadopago', 'pending', null, null, null);
    assert false, 'espaço de outra academia deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%SPACE_NOT_RENTABLE%', sqlerrm; end;
  update spaces set is_active = false where id = s3;
  begin
    perform book(s3, '2026-12-20', '10:00', '11:00');
    assert false, 'espaço inativo deveria ser recusado';
  exception when raise_exception then assert sqlerrm like '%SPACE_NOT_RENTABLE%', sqlerrm; end;
  update spaces set is_active = true where id = s3;

  -- ocupação de aluguel não é derrubada por escrita legada: a legada é que vira forçada
  perform put_occupancy(org, s1, occupancy_period('2026-12-14', '19:30', '20:30'), 'block', gen_random_uuid());
  assert (select forced from space_occupancies where space_id = s1 and source_type = 'block');

  -- trava de exclusão no trigger não é engolida: insert direto sobreposto falha
  begin
    insert into rentals(organization_id, space_id, date, start_time, end_time, status, origin,
      customer_name, base_cents, total_cents, payment_method, payment_status)
    values (org, s1, '2026-12-14', '19:00', '20:00', 'confirmed', 'counter', 'X', 0, 0, 'free', 'not_required');
    assert false, 'sobreposição direta deveria falhar';
  exception when exclusion_violation then null; end;

  -- permissões: só service role executa; RLS só leitura
  assert not has_function_privilege('authenticated', 'book_rental_atomic(uuid,uuid,date,time,time,text,text,uuid,text,text,int,int,text,text,uuid,int,text,text,text,timestamptz,uuid)', 'execute');
  assert not has_function_privilege('anon', 'book_rental_atomic(uuid,uuid,date,time,time,text,text,uuid,text,text,int,int,text,text,uuid,int,text,text,text,timestamptz,uuid)', 'execute');
  assert not has_function_privilege('authenticated', 'expire_rental_holds(uuid,uuid)', 'execute');
  assert not has_function_privilege('anon', 'expire_rental_holds(uuid,uuid)', 'execute');
  assert (select relrowsecurity from pg_class where relname = 'rentals');
  assert (select count(*) from pg_policies where tablename = 'rentals' and cmd <> 'SELECT') = 0;
  assert (select count(*) from pg_policies where tablename = 'rentals' and cmd = 'SELECT') = 1;
end $$;

-- Task 4: pagamento do aluguel (record_rental_checkout_payment), hold vencido marcando o
-- pagamento como falho, estorno generalizado (dayuse_refunds.rental_id) e trava de
-- ressurreição (aluguel encerrado não volta a ocupar).
do $$
declare
  org uuid := 'a0000000-0000-0000-0000-0000000000a1';
  aluno uuid := 'a0000000-0000-0000-0000-0000000000f1';
  s1 uuid;
  r1 uuid; r2 uuid; r3 uuid; r4 uuid;
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  p3 uuid := gen_random_uuid(); p4 uuid := gen_random_uuid();
begin
  select id into s1 from spaces where organization_id = org and number = 1;

  -- pago dentro do prazo confirma e tira o prazo da ocupação
  r1 := book(s1, '2026-12-21', '18:00', '19:00', booker := aluno, hold := now() + interval '30 min');
  insert into payments(id, organization_id, student_id, amount, type, gateway, rental_id)
    values (p1, org, aluno, 80, 'court_rental', 'mercadopago', r1);
  assert record_rental_checkout_payment(p1, 'mp-1') = 'confirmed';
  assert (select status || '/' || payment_status from rentals where id = r1) = 'confirmed/paid';
  assert (select paid_method = 'online' and paid_at is not null and hold_until is null from rentals where id = r1);
  assert (select expires_at from space_occupancies where source_id = r1) is null;
  assert (select status = 'paid' and gateway_payment_id = 'mp-1' and paid_at is not null from payments where id = p1);
  -- reentrega do Mercado Pago
  assert record_rental_checkout_payment(p1, 'mp-1') = 'noop';
  -- pagamento que não é de aluguel
  insert into payments(id, organization_id, student_id, amount, type, gateway)
    values (p4, org, aluno, 10, 'day_use', 'mercadopago');
  assert record_rental_checkout_payment(p4, 'mp-x') = 'noop';
  assert (select status from payments where id = p4) = 'pending';
  -- pagamento inexistente
  assert record_rental_checkout_payment(gen_random_uuid(), 'mp-y') = 'noop';

  -- pago depois do prazo: o dinheiro fica pago, a reserva expira (vira estorno no app)
  r2 := book(s1, '2026-12-21', '20:00', '21:00', booker := aluno, hold := now() - interval '1 s');
  insert into payments(id, organization_id, student_id, amount, type, gateway, rental_id)
    values (p2, org, aluno, 80, 'court_rental', 'mercadopago', r2);
  assert record_rental_checkout_payment(p2, 'mp-2') = 'late';
  assert (select status from payments where id = p2) = 'paid';
  assert (select status from rentals where id = r2) = 'expired';
  assert (select payment_status from rentals where id = r2) = 'pending';
  assert not exists (select 1 from space_occupancies where source_id = r2);

  -- hold que vence marca o pagamento pendente como falho
  r3 := book(s1, '2026-12-22', '18:00', '19:00', booker := aluno, hold := now() - interval '1 s');
  insert into payments(id, organization_id, student_id, amount, type, gateway, rental_id)
    values (p3, org, aluno, 80, 'court_rental', 'mercadopago', r3);
  assert expire_rental_holds(org) = 1;
  assert (select status from payments where id = p3) = 'failed';
  -- pagamento já pago de outro aluguel não é tocado pela varredura
  assert (select status from payments where id = p1) = 'paid';
  -- e se o MP confirmar depois disso, o dinheiro é registrado e vira estorno
  assert record_rental_checkout_payment(p3, 'mp-3') = 'late';
  assert (select status from payments where id = p3) = 'paid';
  assert record_rental_checkout_payment(p3, 'mp-3') = 'noop';

  -- aluguel cancelado (não holding) recebendo pagamento: 'late'
  r4 := book(s1, '2026-12-22', '20:00', '21:00', booker := aluno, hold := now() + interval '30 min');
  insert into payments(organization_id, student_id, amount, type, gateway, rental_id)
    values (org, aluno, 80, 'court_rental', 'mercadopago', r4);
  update rentals set status = 'cancelled' where id = r4;
  assert record_rental_checkout_payment((select id from payments where rental_id = r4), 'mp-4') = 'late';

  -- aluguel encerrado não volta a ocupar (ressuscitar pularia a checagem de sobreposição)
  begin
    update rentals set status = 'confirmed' where id = r2;
    assert false, 'expirado não pode voltar';
  exception when raise_exception then assert sqlerrm like '%RENTAL_REVIVE_FORBIDDEN%', sqlerrm; end;
  begin
    update rentals set status = 'holding', hold_until = now() + interval '1 h' where id = r4;
    assert false, 'cancelado não pode voltar';
  exception when raise_exception then assert sqlerrm like '%RENTAL_REVIVE_FORBIDDEN%', sqlerrm; end;
  -- encerrado → encerrado continua permitido (expirado que a arena marca cancelado)
  update rentals set status = 'cancelled' where id = r2;
  update rentals set status = 'expired' where id = r2;

  -- estorno: de day use OU de aluguel, nunca os dois nem nenhum
  insert into dayuse_refunds(organization_id, rental_id, student_id, amount_cents, cause)
    values (org, r2, aluno, 8000, 'arena_cancelou');
  begin
    insert into dayuse_refunds(organization_id, student_id, amount_cents, cause)
      values (org, aluno, 100, 'arena_cancelou');
    assert false, 'estorno sem origem deveria ser recusado';
  exception when check_violation then null; end;
  begin
    insert into dayuse_refunds(organization_id, rental_id, student_id, amount_cents, cause)
      values (org, r2, aluno, 1, 'arena_cancelou');
    assert false, 'dois estornos do mesmo aluguel';
  exception when unique_violation then null; end;
  insert into dayuse_bookings(id) values ('a0000000-0000-0000-0000-0000000000d1');
  begin
    insert into dayuse_refunds(organization_id, booking_id, rental_id, student_id, amount_cents, cause)
      values (org, 'a0000000-0000-0000-0000-0000000000d1', r3, aluno, 1, 'arena_cancelou');
    assert false, 'estorno com as duas origens';
  exception when check_violation then null; end;
  -- estorno de day use segue funcionando
  insert into dayuse_refunds(organization_id, booking_id, student_id, amount_cents, cause)
    values (org, 'a0000000-0000-0000-0000-0000000000d1', aluno, 500, 'aluno_cancelou');

  -- permissões
  assert not has_function_privilege('authenticated', 'record_rental_checkout_payment(uuid,text)', 'execute');
  assert not has_function_privilege('anon', 'record_rental_checkout_payment(uuid,text)', 'execute');
  assert not has_function_privilege('authenticated', 'rentals_sync_occupancy()', 'execute');
  assert exists (select 1 from pg_indexes where indexname = 'payments_rental_id_idx');
end $$;

-- RLS: quem reservou lê a própria, o admin lê a academia, os outros nada
update rentals set booker_id = 'a0000000-0000-0000-0000-0000000000f1'
  where id = (select id from rentals where status = 'confirmed' order by created_at limit 1);
set role authenticated;
set test.uid = 'a0000000-0000-0000-0000-0000000000f1';
do $$ begin assert (select count(*) from rentals) >= 1; assert (select count(*) from rentals where booker_id is distinct from 'a0000000-0000-0000-0000-0000000000f1') = 0; end $$;
set test.uid = 'a0000000-0000-0000-0000-0000000000f2';
do $$ begin assert (select count(*) from rentals) = 0; end $$;
do $$ begin
  update rentals set customer_name = 'hack';
  assert not found, 'authenticated não escreve';
end $$;
set test.uid = 'a0000000-0000-0000-0000-0000000000f3';
do $$ begin assert (select count(*) from rentals) = (select count(*) from rentals where organization_id = 'a0000000-0000-0000-0000-0000000000a1'); assert (select count(*) from rentals) > 1; end $$;
reset role;
set test.uid = '';

-- migração idempotente: reaplicar não quebra nem duplica
\ir ../../supabase/migrations/20261210120300_rentals.sql
do $$ begin
  assert (select count(*) from pg_trigger where tgname = 'rentals_sync_occupancy') = 1;
end $$;

-- Task 4: reaplicar o 120100 e o 120300 não duplica a check nem o índice
\ir ../../supabase/migrations/20261210120100_payment_type_court_rental.sql
do $$ begin
  assert (select count(*) from pg_constraint where conname = 'dayuse_refunds_one_source_check') = 1;
  assert (select count(*) from pg_indexes where indexname = 'payments_rental_id_idx') = 1;
end $$;
