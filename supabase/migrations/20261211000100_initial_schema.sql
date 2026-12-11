create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  constraint categories_id_user_id_unique unique (id, user_id)
);

create unique index if not exists categories_user_name_unique
  on public.categories (user_id, lower(name));

create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid not null,
  title text not null check (length(btrim(title)) > 0),
  description text not null default '',
  url text not null default '',
  type text not null check (type in ('LINK', 'DOCUMENT', 'IDEA')),
  favorite boolean not null default false,
  image_path text,
  legacy_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resources_category_owner_fkey
    foreign key (category_id, user_id)
    references public.categories (id, user_id)
    on delete restrict,
  constraint resources_image_path_owner_check
    check (
      image_path is null
      or split_part(image_path, '/', 1) = user_id::text
    )
);

create index if not exists resources_user_category_created_idx
  on public.resources (user_id, category_id, created_at desc);

create unique index if not exists resources_user_legacy_id_unique
  on public.resources (user_id, legacy_id)
  where legacy_id is not null;

alter table public.categories enable row level security;
alter table public.resources enable row level security;

drop policy if exists "Users can read their own categories"
  on public.categories;
create policy "Users can read their own categories"
  on public.categories for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own categories"
  on public.categories;
create policy "Users can create their own categories"
  on public.categories for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own categories"
  on public.categories;
create policy "Users can update their own categories"
  on public.categories for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own categories"
  on public.categories;
create policy "Users can delete their own categories"
  on public.categories for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can read their own resources"
  on public.resources;
create policy "Users can read their own resources"
  on public.resources for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own resources"
  on public.resources;
create policy "Users can create their own resources"
  on public.resources for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own resources"
  on public.resources;
create policy "Users can update their own resources"
  on public.resources for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own resources"
  on public.resources;
create policy "Users can delete their own resources"
  on public.resources for delete
  to authenticated
  using ((select auth.uid()) = user_id);

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'resource-images',
  'resource-images',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/gif', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can read their own resource images"
  on storage.objects;
create policy "Users can read their own resource images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resource-images'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can upload their own resource images"
  on storage.objects;
create policy "Users can upload their own resource images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resource-images'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can update their own resource images"
  on storage.objects;
create policy "Users can update their own resource images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resource-images'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'resource-images'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can delete their own resource images"
  on storage.objects;
create policy "Users can delete their own resource images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resource-images'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
