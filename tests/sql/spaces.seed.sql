-- Dados anteriores à migração, para provar o backfill de espaços.
insert into organizations (id) values ('00000000-0000-0000-0000-0000000000a1'),
                                      ('00000000-0000-0000-0000-0000000000a2');
insert into classes (organization_id, court) values ('00000000-0000-0000-0000-0000000000a1', 1);
insert into dayuse_slots (organization_id, court, date, start_time, end_time)
  values ('00000000-0000-0000-0000-0000000000a1', 2, '2026-12-10', '09:00', '10:00');
-- a2 não usa quadra nenhuma: não ganha espaço
