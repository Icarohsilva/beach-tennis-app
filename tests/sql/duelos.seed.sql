-- Dados anteriores à migração dos Duelos. O stub de `profiles` só tem `id`: as migrações dos
-- Duelos referenciam apenas `profiles(id)` (rodam também nas bases de `spaces` e `mirror`, que
-- não têm estas colunas), e as colunas que as tasks seguintes leem (busca, ranking) entram aqui,
-- só para a base do teste de Duelos.
alter table profiles
  add column full_name text,
  add column gender text,
  add column city text,
  add column avatar_url text,
  add column is_dependent boolean not null default false;

-- Quatro pessoas: criador, adversário e mais duas para as vagas de dupla.
insert into profiles (id, full_name, gender, city) values
  ('00000000-0000-0000-0000-0000000000d1', 'Ana Souza',   'F', 'Florianópolis'),
  ('00000000-0000-0000-0000-0000000000d2', 'Bruno Lima',  'M', 'Florianópolis'),
  ('00000000-0000-0000-0000-0000000000d3', 'Carla Dias',  'F', 'Santos'),
  ('00000000-0000-0000-0000-0000000000d4', 'Diego Rocha', 'M', 'Recife');
