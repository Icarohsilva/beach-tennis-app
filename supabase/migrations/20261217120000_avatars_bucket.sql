-- Bucket de fotos de perfil (Duelos: ranking, busca, convite e confrontos).
-- Leitura pública, como `org-logos`: a URL leva um nome aleatório (`<profile_id>/<uuid>.jpg`) e só
-- é entregue a quem a tela já mostra (quem entrou nos Duelos aceitou "Sua foto" como dado público).
-- ESCRITA SÓ PELO SERVIDOR (service role, `features/perfil/avatarActions.ts`): não há policy de
-- insert/update/delete para `authenticated`, então ninguém escreve direto no bucket pelo navegador.
-- Limite de 1 MB e só JPEG/PNG/WebP, conferidos de novo no servidor. Idempotente.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 1048576,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "avatars public read" on storage.objects;
create policy "avatars public read"
  on storage.objects for select
  using (bucket_id = 'avatars');
