alter table public.resources
  add column if not exists deleted_at timestamptz;

create index if not exists resources_user_deleted_at_idx
  on public.resources (user_id, deleted_at)
  where deleted_at is not null;
