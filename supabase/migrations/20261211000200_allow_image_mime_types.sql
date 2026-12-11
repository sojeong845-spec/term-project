update storage.buckets
set
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/*']
where id = 'resource-images';
