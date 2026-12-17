-- Semente do teste da manutenção diária dos Duelos (tests/sql/duelos_manutencao.test.sql).
-- O stub de `profiles` só tem `id`, que é tudo o que as funções da manutenção leem.
insert into profiles (id) values
  ('00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000d2'),
  ('00000000-0000-0000-0000-0000000000d3'),
  ('00000000-0000-0000-0000-0000000000d4');
