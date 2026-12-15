alter table public.resources
  add column if not exists document_name text,
  add column if not exists document_extension text,
  add column if not exists document_size bigint,
  add column if not exists document_path text;

alter table public.resources
  drop constraint if exists resources_document_path_owner_check,
  add constraint resources_document_path_owner_check
    check (
      document_path is null
      or split_part(document_path, '/', 1) = user_id::text
    );

alter table public.resources
  drop constraint if exists resources_document_metadata_check,
  add constraint resources_document_metadata_check
    check (
      (
        document_path is null
        and document_name is null
        and document_extension is null
        and document_size is null
      )
      or
      (
        document_path is not null
        and document_name is not null
        and length(btrim(document_name)) > 0
        and document_extension is not null
        and document_extension in (
          'pdf',
          'ppt',
          'pptx',
          'doc',
          'docx',
          'hwp',
          'hwpx'
        )
        and document_size is not null
        and document_size > 0
        and document_size <= 20971520
      )
    );

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'resource-documents',
  'resource-documents',
  false,
  20971520,
  array[
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/x-hwp',
    'application/vnd.hancom.hwp',
    'application/vnd.hancom.hwp+zip',
    'application/hwp',
    'application/haansoft-hwp',
    'application/zip',
    'application/octet-stream'
  ]
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can read their own resource documents"
  on storage.objects;
create policy "Users can read their own resource documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resource-documents'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can upload their own resource documents"
  on storage.objects;
create policy "Users can upload their own resource documents"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resource-documents'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can update their own resource documents"
  on storage.objects;
create policy "Users can update their own resource documents"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resource-documents'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'resource-documents'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can delete their own resource documents"
  on storage.objects;
create policy "Users can delete their own resource documents"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resource-documents'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
