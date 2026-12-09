-- Dados anteriores à migração de espelhamento, para provar o backfill de ocupações.
-- Datas relativas a hoje: a janela do backfill é "últimos 30 dias em diante".
insert into organizations (id) values ('00000000-0000-0000-0000-0000000000b1');

insert into classes (id, organization_id, court, start_time, end_time)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 4, '10:00', '11:00');

insert into class_sessions (id, organization_id, class_id, session_date, status) values
  -- dentro da janela: ocupa
  ('aaaaaaaa-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000b1',
   'aaaaaaaa-0000-0000-0000-000000000001', current_date - 10, 'completed'),
  -- antes da janela: não ocupa
  ('aaaaaaaa-0000-0000-0000-000000000012', '00000000-0000-0000-0000-0000000000b1',
   'aaaaaaaa-0000-0000-0000-000000000001', current_date - 40, 'completed'),
  -- cancelada: não ocupa
  ('aaaaaaaa-0000-0000-0000-000000000013', '00000000-0000-0000-0000-0000000000b1',
   'aaaaaaaa-0000-0000-0000-000000000001', current_date + 3, 'cancelled');

insert into dayuse_slots (id, organization_id, court, date, start_time, end_time, is_active) values
  -- sobreposto à aula de 10 dias atrás: conflito que já existia, vira marca e não erro
  ('aaaaaaaa-0000-0000-0000-000000000021', '00000000-0000-0000-0000-0000000000b1',
   4, current_date - 10, '10:30', '11:30', true),
  -- inativo: não ocupa
  ('aaaaaaaa-0000-0000-0000-000000000022', '00000000-0000-0000-0000-0000000000b1',
   4, current_date + 1, '10:00', '11:00', false);

-- torneio antigo (só `start_time`, sem quadras declaradas): não bloqueia nada
insert into tournaments (id, organization_id, date, start_time) values
  ('aaaaaaaa-0000-0000-0000-000000000031', '00000000-0000-0000-0000-0000000000b1',
   current_date + 5, '08:00');
