-- Dados anteriores à migração, para provar o backfill de espaços e a semente 1 e 2.
insert into organizations (id) values ('00000000-0000-0000-0000-0000000000a1'),
                                      ('00000000-0000-0000-0000-0000000000a2'),
                                      ('00000000-0000-0000-0000-0000000000a3');
insert into classes (organization_id, court) values ('00000000-0000-0000-0000-0000000000a1', 1);
insert into dayuse_slots (organization_id, court, date, start_time, end_time)
  values ('00000000-0000-0000-0000-0000000000a1', 2, '2026-12-10', '09:00', '10:00');
-- a2 não usa quadra nenhuma: ganha só a semente (1 e 2)
-- a3 só usa a quadra 5: ganha 5 pelo backfill e 1 e 2 pela semente
insert into classes (organization_id, court) values ('00000000-0000-0000-0000-0000000000a3', 5);
-- um admin de a1, para medir a RLS de `spaces`
insert into memberships (user_id, organization_id, role)
  values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'admin');
