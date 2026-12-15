import type { Resource } from "../types";
import type { Database } from "../lib/supabase";
import { supabase } from "../lib/supabase";

type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type ResourceRow = Database["public"]["Tables"]["resources"]["Row"];
type ResourceInsert = Database["public"]["Tables"]["resources"]["Insert"];

export interface ArchiveCategory {
  id: string;
  name: string;
}

export interface ArchiveResource extends Resource {
  categoryId: string;
  createdAt: string;
  deletedAt: string | null;
  imagePath: string | null;
  documentName: string | null;
  documentExtension: string | null;
  documentSize: number | null;
  documentPath: string | null;
}

export interface ArchiveSnapshot {
  categories: ArchiveCategory[];
  resources: ArchiveResource[];
  trashResources: ArchiveResource[];
  migrationStatus: MigrationStatus;
  imageWarnings: string[];
}

export interface ResourceInput {
  title: string;
  description: string;
  url: string;
  category: string;
  type: string;
}

export type MigrationStatus =
  | { state: "none" }
  | {
      state: "available";
      resourceCount: number;
      imageCount: number;
      verificationMessage?: string;
    }
  | { state: "completed" }
  | { state: "invalid"; message: string };

export interface MigrationProgress {
  completed: number;
  total: number;
}

export interface MigrationResult {
  resourceCount: number;
  imageCount: number;
}

const STORAGE_KEY = "moamoa-resources";
const CATEGORY_KEY = "moamoa-categories";
const MIGRATION_KEY = "moamoa-local-migration-v1";
const MIGRATION_LOCK_KEY = "moamoa-local-migration-lock-v1";
const IMAGE_BUCKET = "resource-images";
const DOCUMENT_BUCKET = "resource-documents";
const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;
const SIGNED_URL_SECONDS = 60 * 60;
export const TRASH_RETENTION_DAYS = 7;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const DEFAULT_CATEGORIES = [
  "팀플 자료",
  "개별자료",
  "메모",
  "아이디어",
  "기타",
];

interface LegacySnapshot {
  categories: string[];
  resources: Resource[];
}

interface LegacyStorageValues {
  resources: string | null;
  categories: string | null;
}

interface MigrationMarker {
  state: "completed";
  userId: string;
  completedAt: string;
  resourceCount: number;
  imageCount: number;
}

interface MigrationLock {
  userId: string;
  token: string;
  expiresAt: number;
}

const DOCUMENT_EXTENSIONS = new Set([
  "pdf",
  "ppt",
  "pptx",
  "doc",
  "docx",
  "hwp",
  "hwpx",
]);

const DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/x-hwp",
  "application/vnd.hancom.hwp",
  "application/vnd.hancom.hwp+zip",
  "application/hwp",
  "application/haansoft-hwp",
  "application/zip",
  "application/octet-stream",
]);

function getClient() {
  if (!supabase) {
    throw new Error("Supabase 환경변수가 설정되지 않았습니다.");
  }
  return supabase;
}

function throwIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

function requireData<T>(data: T | null, message: string): T {
  if (data === null) throw new Error(message);
  return data;
}

function normalizeCategory(name: string) {
  return name.trim() === "자격증" ? "개별자료" : name.trim();
}

function readLegacyStorageValues(): LegacyStorageValues {
  return {
    resources: localStorage.getItem(STORAGE_KEY),
    categories: localStorage.getItem(CATEGORY_KEY),
  };
}

function parseLegacySnapshot(
  source = readLegacyStorageValues()
): LegacySnapshot {
  const parsedResources: unknown = source.resources
    ? JSON.parse(source.resources)
    : [];
  const parsedCategories: unknown = source.categories
    ? JSON.parse(source.categories)
    : [];

  if (!Array.isArray(parsedResources) || !Array.isArray(parsedCategories)) {
    throw new Error("기존 브라우저 자료 형식이 올바르지 않습니다.");
  }

  const resources = parsedResources.map((value, index): Resource => {
    if (!value || typeof value !== "object") {
      throw new Error(`${index + 1}번째 기존 자료 형식이 올바르지 않습니다.`);
    }

    const item = value as Record<string, unknown>;
    if (
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      typeof item.description !== "string" ||
      typeof item.url !== "string" ||
      typeof item.category !== "string" ||
      !item.category.trim() ||
      typeof item.type !== "string" ||
      !["LINK", "DOCUMENT", "IDEA"].includes(item.type) ||
      typeof item.favorite !== "boolean" ||
      (item.image !== undefined && typeof item.image !== "string")
    ) {
      throw new Error(`${index + 1}번째 기존 자료의 필수 값이 올바르지 않습니다.`);
    }

    return {
      id: item.id,
      title: item.title,
      description: item.description,
      url: item.url,
      category: normalizeCategory(item.category),
      type: item.type,
      favorite: item.favorite,
      image: (item.image as string | undefined) || "",
    };
  });

  const ids = resources.map((item) => item.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("기존 자료에 중복 ID가 있어 안전하게 이전할 수 없습니다.");
  }

  const categories = parsedCategories.map((value, index) => {
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`${index + 1}번째 기존 카테고리 이름이 올바르지 않습니다.`);
    }
    return normalizeCategory(value);
  });

  const uniqueCategories = new Map<string, string>();
  for (const name of [...categories, ...resources.map((item) => item.category)]) {
    if (name && name !== "전체") {
      uniqueCategories.set(name.toLocaleLowerCase(), name);
    }
  }

  return {
    categories: [...uniqueCategories.values()],
    resources,
  };
}

function claimMigrationLock(userId: string): MigrationLock {
  const rawLock = localStorage.getItem(MIGRATION_LOCK_KEY);
  if (rawLock) {
    let currentLock: MigrationLock;
    try {
      currentLock = JSON.parse(rawLock) as MigrationLock;
    } catch {
      throw new Error(
        "기존 자료 이전 잠금 상태를 확인할 수 없습니다. 기존 자료는 보존되어 있습니다."
      );
    }

    if (
      typeof currentLock.userId !== "string" ||
      typeof currentLock.token !== "string" ||
      typeof currentLock.expiresAt !== "number"
    ) {
      throw new Error(
        "기존 자료 이전 잠금 상태가 올바르지 않습니다. 기존 자료는 보존되어 있습니다."
      );
    }
    if (currentLock.expiresAt > Date.now()) {
      throw new Error(
        currentLock.userId === userId
          ? "이 브라우저의 다른 탭에서 자료를 이전하고 있습니다."
          : "이 브라우저의 자료가 다른 계정으로 이전 중입니다. 잠시 후 다시 확인해 주세요."
      );
    }
  }

  const lock: MigrationLock = {
    userId,
    token: crypto.randomUUID(),
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  localStorage.setItem(MIGRATION_LOCK_KEY, JSON.stringify(lock));
  return lock;
}

function refreshMigrationLock(lock: MigrationLock) {
  const rawLock = localStorage.getItem(MIGRATION_LOCK_KEY);
  if (!rawLock) {
    throw new Error("이전 잠금이 만료되어 완료 처리를 중단했습니다.");
  }

  const currentLock = JSON.parse(rawLock) as MigrationLock;
  if (currentLock.token !== lock.token) {
    throw new Error("이전 잠금 소유자가 변경되어 완료 처리를 중단했습니다.");
  }

  lock.expiresAt = Date.now() + 10 * 60 * 1000;
  localStorage.setItem(MIGRATION_LOCK_KEY, JSON.stringify(lock));
}

function releaseMigrationLock(lock: MigrationLock) {
  const rawLock = localStorage.getItem(MIGRATION_LOCK_KEY);
  if (!rawLock) return;
  const currentLock = JSON.parse(rawLock) as MigrationLock;
  if (currentLock.token === lock.token) {
    localStorage.removeItem(MIGRATION_LOCK_KEY);
  }
}

export function inspectLegacyMigration(): MigrationStatus {
  try {
    const rawMarker = localStorage.getItem(MIGRATION_KEY);
    if (rawMarker) {
      const marker: unknown = JSON.parse(rawMarker);
      if (
        !marker ||
        typeof marker !== "object" ||
        !("state" in marker) ||
        !("userId" in marker) ||
        marker.state !== "completed" ||
        typeof marker.userId !== "string"
      ) {
        return {
          state: "invalid",
          message:
            "이전 상태 기록을 읽을 수 없습니다. 기존 자료는 그대로 보존되었으며 자동 이전은 중단했습니다.",
        };
      }

      return { state: "completed" };
    }

    const snapshot = parseLegacySnapshot();
    if (!snapshot.categories.length && !snapshot.resources.length) {
      return { state: "none" };
    }

    return {
      state: "available",
      resourceCount: snapshot.resources.length,
      imageCount: snapshot.resources.filter((item) => item.image).length,
    };
  } catch (error) {
    return {
      state: "invalid",
      message:
        error instanceof Error
          ? error.message
          : "기존 브라우저 자료를 확인하지 못했습니다.",
    };
  }
}

async function fetchCategories(userId: string): Promise<CategoryRow[]> {
  const client = getClient();
  const { data, error } = await client
    .from("categories")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  throwIfError(error);
  return requireData(data, "카테고리 목록이 비어 있습니다.");
}

async function ensureCategory(
  userId: string,
  name: string
): Promise<CategoryRow> {
  const client = getClient();
  const normalizedName = name.trim();
  const matching = (await fetchCategories(userId)).find(
    (category) =>
      category.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase()
  );
  if (matching) return matching;

  const { data, error } = await client
    .from("categories")
    .insert({ user_id: userId, name: normalizedName })
    .select("*")
    .single();

  if (!error) return requireData(data, "카테고리를 추가하지 못했습니다.");
  if (error.code === "23505") {
    const insertedByAnotherRequest = (await fetchCategories(userId)).find(
      (category) =>
        category.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase()
    );
    if (insertedByAnotherRequest) return insertedByAnotherRequest;
  }
  throw new Error(error.message);
}

async function signImagePaths(paths: string[]) {
  const signedUrls = new Map<string, string>();
  if (!paths.length) return { signedUrls, warnings: [] as string[] };

  const { data, error } = await getClient()
    .storage.from(IMAGE_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) {
    return { signedUrls, warnings: [error.message] };
  }
  if (!data) {
    return {
      signedUrls,
      warnings: ["이미지 접근 주소 응답이 비어 있습니다."],
    };
  }

  const warnings: string[] = [];
  for (const item of data) {
    if (item.path && item.signedUrl) {
      signedUrls.set(item.path, item.signedUrl);
    }
  }
  for (const path of paths) {
    if (!signedUrls.has(path)) {
      warnings.push(`이미지 접근 주소를 만들지 못했습니다: ${path}`);
    }
  }
  return { signedUrls, warnings };
}

export async function loadArchive(userId: string): Promise<ArchiveSnapshot> {
  const client = getClient();
  const cleanupWarnings = await purgeExpiredTrash(userId);
  let categoryRows = await fetchCategories(userId);

  if (categoryRows.length === 0) {
    const { error } = await client.from("categories").insert(
      DEFAULT_CATEGORIES.map((name) => ({ user_id: userId, name }))
    );
    if (error && error.code !== "23505") throw new Error(error.message);
    categoryRows = await fetchCategories(userId);
  }

  const trashCutoff = new Date(Date.now() - TRASH_RETENTION_MS).toISOString();
  const [activeResult, trashResult] = await Promise.all([
    client
      .from("resources")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("resources")
      .select("*")
      .eq("user_id", userId)
      .not("deleted_at", "is", null)
      .gte("deleted_at", trashCutoff)
      .order("deleted_at", { ascending: false }),
  ]);
  throwIfError(activeResult.error);
  throwIfError(trashResult.error);
  const rows = requireData(activeResult.data, "자료 목록을 불러오지 못했습니다.");
  const trashRows = requireData(
    trashResult.data,
    "휴지통 자료를 불러오지 못했습니다."
  );
  if (categoryRows.length === 0) {
    throw new Error("카테고리를 준비하지 못했습니다. 다시 시도해 주세요.");
  }

  const categoryById = new Map(
    categoryRows.map((category) => [category.id, category])
  );
  const missingCategory = [...rows, ...trashRows].find(
    (resource) => !categoryById.has(resource.category_id)
  );
  if (missingCategory) {
    throw new Error(
      `자료 "${missingCategory.title}"의 카테고리를 확인할 수 없습니다.`
    );
  }

  const imagePaths = [
    ...new Set(
      [...rows, ...trashRows]
        .map((resource) => resource.image_path)
        .filter((path): path is string => Boolean(path))
    ),
  ];
  const signedResult = await signImagePaths(imagePaths);
  const initialMigrationStatus = inspectLegacyMigration();
  let migrationStatus: MigrationStatus = initialMigrationStatus;
  if (initialMigrationStatus.state === "available") {
    const availableStatus = initialMigrationStatus;
    try {
      const originalSource = readLegacyStorageValues();
      const legacySnapshot = parseLegacySnapshot(originalSource);
      migrationStatus = await reconcileExistingMigration(
        userId,
        originalSource,
        legacySnapshot,
        categoryRows,
        [...rows, ...trashRows],
        availableStatus
      );
    } catch (error) {
      migrationStatus = {
        ...availableStatus,
        verificationMessage:
          error instanceof Error
            ? `기존 자료를 대조하지 못했습니다. 완료 표식은 저장하지 않았습니다. ${error.message}`
            : "기존 자료를 대조하지 못했습니다. 완료 표식은 저장하지 않았습니다.",
      };
    }
  }

  return {
    categories: categoryRows.map(({ id, name }) => ({ id, name })),
    resources: rows.map((resource) => ({
      id: resource.id,
      title: resource.title,
      description: resource.description,
      url: resource.url,
      category: categoryById.get(resource.category_id)!.name,
      categoryId: resource.category_id,
      createdAt: resource.created_at,
      deletedAt: resource.deleted_at,
      type: resource.type,
      favorite: resource.favorite,
      imagePath: resource.image_path,
      image: resource.image_path
        ? signedResult.signedUrls.get(resource.image_path)
        : "",
      documentName: resource.document_name,
      documentExtension: resource.document_extension,
      documentSize: resource.document_size,
      documentPath: resource.document_path,
    })),
    trashResources: trashRows.map((resource) => ({
      id: resource.id,
      title: resource.title,
      description: resource.description,
      url: resource.url,
      category: categoryById.get(resource.category_id)!.name,
      categoryId: resource.category_id,
      createdAt: resource.created_at,
      deletedAt: resource.deleted_at,
      type: resource.type,
      favorite: resource.favorite,
      imagePath: resource.image_path,
      image: resource.image_path
        ? signedResult.signedUrls.get(resource.image_path)
        : "",
      documentName: resource.document_name,
      documentExtension: resource.document_extension,
      documentSize: resource.document_size,
      documentPath: resource.document_path,
    })),
    migrationStatus,
    imageWarnings: [...cleanupWarnings, ...signedResult.warnings],
  };
}

export async function createCategory(
  userId: string,
  name: string
): Promise<ArchiveCategory> {
  const { data, error } = await getClient()
    .from("categories")
    .insert({ user_id: userId, name: name.trim() })
    .select("id, name")
    .single();
  throwIfError(error);
  return requireData(data, "카테고리를 추가하지 못했습니다.");
}

export async function renameCategory(
  userId: string,
  id: string,
  name: string
): Promise<ArchiveCategory> {
  const { data, error } = await getClient()
    .from("categories")
    .update({ name: name.trim() })
    .eq("id", id)
    .eq("user_id", userId)
    .select("id, name")
    .single();
  throwIfError(error);
  return requireData(data, "카테고리를 수정하지 못했습니다.");
}

export async function deleteCategory(
  userId: string,
  category: ArchiveCategory,
  categories: ArchiveCategory[]
): Promise<ArchiveCategory | null> {
  const client = getClient();
  const { data: linkedResources, error: linkedError } = await client
    .from("resources")
    .select("id")
    .eq("user_id", userId)
    .eq("category_id", category.id);
  throwIfError(linkedError);
  const linkedRows = requireData(
    linkedResources,
    "카테고리 자료를 확인하지 못했습니다."
  );

  let fallback =
    categories.find((candidate) => candidate.id !== category.id) || null;
  if (linkedRows.length && !fallback) {
    const fallbackName =
      category.name.toLocaleLowerCase() === "팀플 자료" ? "기타" : "팀플 자료";
    fallback = await ensureCategory(userId, fallbackName);
  }

  if (linkedRows.length && fallback) {
    const { error: moveError } = await client
      .from("resources")
      .update({
        category_id: fallback.id,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("category_id", category.id);
    throwIfError(moveError);
  }

  const { error } = await client
    .from("categories")
    .delete()
    .eq("id", category.id)
    .eq("user_id", userId);
  throwIfError(error);
  return fallback ? { id: fallback.id, name: fallback.name } : null;
}

async function uploadResourceImage(
  userId: string,
  resourceId: string,
  file: File
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("이미지 파일만 업로드할 수 있습니다.");
  }
  if (file.size > IMAGE_MAX_BYTES) {
    throw new Error("이미지는 2MB 이하만 업로드할 수 있습니다.");
  }

  const extension = file.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "img";
  const path = `${userId}/${resourceId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await getClient()
    .storage.from(IMAGE_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
  throwIfError(error);
  return path;
}

function getDocumentExtension(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase() || "";
  return DOCUMENT_EXTENSIONS.has(extension) ? extension : null;
}

async function uploadResourceDocument(
  userId: string,
  resourceId: string,
  file: File
): Promise<string> {
  const extension = getDocumentExtension(file.name);
  if (!extension) {
    throw new Error(
      "PDF, PPT/PPTX, DOC/DOCX, HWP/HWPX 파일만 업로드할 수 있습니다."
    );
  }
  if (file.size > DOCUMENT_MAX_BYTES) {
    throw new Error("문서 파일은 20MB 이하만 업로드할 수 있습니다.");
  }
  if (
    file.type &&
    file.type !== "application/octet-stream" &&
    !DOCUMENT_MIME_TYPES.has(file.type.toLowerCase())
  ) {
    throw new Error("지원하지 않는 문서 형식입니다.");
  }

  const path = `${userId}/${resourceId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await getClient()
    .storage.from(DOCUMENT_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });
  throwIfError(error);
  return path;
}

async function removeStorageObject(bucket: string, path: string) {
  try {
    const { error } = await getClient()
      .storage.from(bucket)
      .remove([path]);
    return error?.message || null;
  } catch (error) {
    return error instanceof Error ? error.message : "Storage 요청에 실패했습니다.";
  }
}

async function removeImage(path: string) {
  return removeStorageObject(IMAGE_BUCKET, path);
}

async function removeDocument(path: string) {
  return removeStorageObject(DOCUMENT_BUCKET, path);
}

export async function saveResource(
  userId: string,
  input: ResourceInput,
  categories: ArchiveCategory[],
  existing: ArchiveResource | null,
  selectedImage: File | null,
  removeExistingImage: boolean,
  selectedDocument: File | null,
  removeExistingDocument: boolean
): Promise<{ resource: ArchiveResource; warning: string | null }> {
  const client = getClient();
  const category = categories.find((item) => item.name === input.category);
  if (!category) throw new Error("선택한 카테고리를 찾을 수 없습니다.");

  const resourceId = existing?.id || crypto.randomUUID();
  const oldImagePath = existing?.imagePath || null;
  const oldDocumentPath = existing?.documentPath || null;
  let imagePath = removeExistingImage ? null : oldImagePath;
  let documentPath = removeExistingDocument ? null : oldDocumentPath;
  let documentName = removeExistingDocument ? null : existing?.documentName || null;
  let documentExtension = removeExistingDocument
    ? null
    : existing?.documentExtension || null;
  let documentSize = removeExistingDocument
    ? null
    : existing?.documentSize || null;
  let uploadedPath: string | null = null;
  let uploadedDocumentPath: string | null = null;
  let databaseRequestFinished = false;
  let writeCommitted = false;

  try {
    if (selectedImage) {
      uploadedPath = await uploadResourceImage(userId, resourceId, selectedImage);
      imagePath = uploadedPath;
    }
    if (selectedDocument) {
      uploadedDocumentPath = await uploadResourceDocument(
        userId,
        resourceId,
        selectedDocument
      );
      documentPath = uploadedDocumentPath;
      documentName = selectedDocument.name;
      documentExtension = getDocumentExtension(selectedDocument.name);
      documentSize = selectedDocument.size;
    }

    const values = {
      user_id: userId,
      category_id: category.id,
      title: input.title.trim(),
      description: input.description.trim(),
      url: input.url.trim(),
      type: input.type,
      image_path: imagePath,
      document_name: documentName,
      document_extension: documentExtension,
      document_size: documentSize,
      document_path: documentPath,
      updated_at: new Date().toISOString(),
    };

    let data: ResourceRow;
    if (existing) {
      const result = await client
        .from("resources")
        .update(values)
        .eq("id", existing.id)
        .eq("user_id", userId)
        .select("*")
        .single();
      databaseRequestFinished = true;
      throwIfError(result.error);
      writeCommitted = true;
      data = requireData(result.data, "자료 수정 결과를 확인하지 못했습니다.");
    } else {
      const insertValues: ResourceInsert = {
        id: resourceId,
        ...values,
        favorite: false,
        legacy_id: null,
      };
      const result = await client
        .from("resources")
        .insert(insertValues)
        .select("*")
        .single();
      databaseRequestFinished = true;
      throwIfError(result.error);
      writeCommitted = true;
      data = requireData(result.data, "새 자료 저장 결과를 확인하지 못했습니다.");
    }

    let warning: string | null = null;
    if (oldImagePath && oldImagePath !== imagePath) {
      const cleanupError = await removeImage(oldImagePath);
      if (cleanupError) {
        warning = `자료는 저장했지만 이전 이미지 정리에 실패했습니다: ${cleanupError}`;
      }
    }
    if (oldDocumentPath && oldDocumentPath !== documentPath) {
      const cleanupError = await removeDocument(oldDocumentPath);
      if (cleanupError) {
        warning = [
          warning,
          `자료는 저장했지만 이전 문서 정리에 실패했습니다: ${cleanupError}`,
        ]
          .filter(Boolean)
          .join(" ");
      }
    }

    let signedImage = "";
    if (data.image_path) {
      try {
        const signedResult = await signImagePaths([data.image_path]);
        signedImage = signedResult.signedUrls.get(data.image_path) || "";
        if (signedResult.warnings.length) {
          warning = [warning, ...signedResult.warnings].filter(Boolean).join(" ");
        }
      } catch (error) {
        warning = error instanceof Error ? error.message : "이미지 주소를 만들지 못했습니다.";
      }
    }

    return {
      resource: {
        id: data.id,
        title: data.title,
        description: data.description,
        url: data.url,
        category: category.name,
        categoryId: data.category_id,
        createdAt: data.created_at,
        deletedAt: data.deleted_at,
        type: data.type,
        favorite: data.favorite,
        imagePath: data.image_path,
        image: signedImage,
        documentName: data.document_name,
        documentExtension: data.document_extension,
        documentSize: data.document_size,
        documentPath: data.document_path,
      },
      warning,
    };
  } catch (error) {
    const baseMessage =
      error instanceof Error
        ? error.message
        : "자료 저장에 실패했습니다.";
    const cleanupErrors: string[] = [];

    if (uploadedPath && databaseRequestFinished && !writeCommitted) {
      const cleanupError = await removeImage(uploadedPath);
      if (cleanupError) {
        cleanupErrors.push(`임시 이미지 정리 실패: ${cleanupError}`);
      }
    }
    if (uploadedDocumentPath && databaseRequestFinished && !writeCommitted) {
      const cleanupError = await removeDocument(uploadedDocumentPath);
      if (cleanupError) {
        cleanupErrors.push(`임시 문서 정리 실패: ${cleanupError}`);
      }
    }

    if (cleanupErrors.length) {
      throw new Error(`${baseMessage} ${cleanupErrors.join(" ")}`);
    }
    if (uploadedPath && !databaseRequestFinished) {
      throw new Error(
        `${baseMessage} 서버 반영 여부를 확인할 수 없어 업로드 이미지는 안전을 위해 유지했습니다. 자료 목록을 새로고침해 확인해 주세요.`
      );
    }
    if (uploadedDocumentPath && !databaseRequestFinished) {
      throw new Error(
        `${baseMessage} 서버 반영 여부를 확인할 수 없어 업로드 문서는 안전을 위해 유지했습니다. 자료 목록을 새로고침해 확인해 주세요.`
      );
    }
    throw error;
  }
}

export async function toggleResourceFavorite(
  userId: string,
  resource: ArchiveResource
): Promise<boolean> {
  const { data, error } = await getClient()
    .from("resources")
    .update({
      favorite: !resource.favorite,
      updated_at: new Date().toISOString(),
    })
    .eq("id", resource.id)
    .eq("user_id", userId)
    .select("favorite")
    .single();
  throwIfError(error);
  return requireData(data, "즐겨찾기 변경 결과를 확인하지 못했습니다.")
    .favorite;
}

export async function deleteResource(
  userId: string,
  id: string
): Promise<string> {
  const deletedAt = new Date().toISOString();
  const { data, error } = await getClient()
    .from("resources")
    .update({
      deleted_at: deletedAt,
      updated_at: deletedAt,
    })
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .single();
  throwIfError(error);
  requireData(data, "휴지통으로 옮길 자료를 찾지 못했습니다.");
  return deletedAt;
}

export async function restoreResource(
  userId: string,
  id: string
): Promise<void> {
  const cutoff = new Date(Date.now() - TRASH_RETENTION_MS).toISOString();
  const { data, error } = await getClient()
    .from("resources")
    .update({ deleted_at: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .gte("deleted_at", cutoff)
    .select("id")
    .single();
  throwIfError(error);
  requireData(data, "복구할 자료가 없거나 보관 기간이 지났습니다.");
}

export async function permanentlyDeleteResource(
  userId: string,
  id: string
): Promise<string | null> {
  const { data, error } = await getClient()
    .from("resources")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("image_path, document_path")
    .single();
  throwIfError(error);
  const deletedResource = requireData(data, "영구 삭제할 자료를 찾지 못했습니다.");

  const warnings: string[] = [];
  if (deletedResource.image_path) {
    const cleanupError = await removeImage(deletedResource.image_path);
    if (cleanupError) {
      warnings.push(`Storage 이미지 정리에 실패했습니다: ${cleanupError}`);
    }
  }
  if (deletedResource.document_path) {
    const cleanupError = await removeDocument(deletedResource.document_path);
    if (cleanupError) {
      warnings.push(`Storage 문서 정리에 실패했습니다: ${cleanupError}`);
    }
  }
  return warnings.length
    ? `자료는 영구 삭제했지만 ${warnings.join(" ")}`
    : null;
}

export async function downloadResourceDocument(
  userId: string,
  resource: ArchiveResource
): Promise<void> {
  if (!resource.documentPath) {
    throw new Error("다운로드할 문서가 없습니다.");
  }
  if (!resource.documentPath.startsWith(`${userId}/`)) {
    throw new Error("현재 사용자 소유의 문서가 아닙니다.");
  }

  const { data, error } = await getClient()
    .storage.from(DOCUMENT_BUCKET)
    .createSignedUrl(resource.documentPath, SIGNED_URL_SECONDS, {
      download: resource.documentName || true,
    });
  throwIfError(error);
  const signedUrl = requireData(
    data?.signedUrl || null,
    "문서 다운로드 주소를 만들지 못했습니다."
  );

  const anchor = window.document.createElement("a");
  anchor.href = signedUrl;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.download = resource.documentName || "document";
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function purgeExpiredTrash(userId: string): Promise<string[]> {
  const cutoff = new Date(Date.now() - TRASH_RETENTION_MS).toISOString();
  const { data, error } = await getClient()
    .from("resources")
    .select("id")
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .lt("deleted_at", cutoff);
  throwIfError(error);
  const expiredResources = requireData(
    data,
    "보관 기간이 지난 자료를 확인하지 못했습니다."
  );
  const warnings: string[] = [];

  for (const resource of expiredResources) {
    const warning = await permanentlyDeleteResource(userId, resource.id);
    if (warning) warnings.push(warning);
  }

  return warnings;
}

function parseImageDataUrl(value: string): Blob {
  const match = value.match(/^data:(image\/[^;,]+);base64,([\s\S]*)$/i);
  if (!match) {
    throw new Error(
      "기존 이미지가 Base64 이미지 형식이 아닙니다. 원본은 그대로 보존되며 이전 완료 처리되지 않았습니다."
    );
  }

  const mimeType = match[1].toLowerCase();
  const decoded = atob(match[2]);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  const blob = new Blob([bytes], { type: mimeType });
  if (blob.size > IMAGE_MAX_BYTES) {
    throw new Error("기존 이미지가 2MB를 초과해 이전하지 못했습니다.");
  }
  return blob;
}

async function sha256(value: ArrayBuffer | Uint8Array): Promise<string> {
  const input =
    value instanceof Uint8Array ? Uint8Array.from(value).buffer : value;
  const digest = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

async function legacyImagePath(
  userId: string,
  legacyId: string,
  blob: Blob
): Promise<string> {
  const digest = await sha256(new TextEncoder().encode(legacyId));
  const extension =
    blob.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "img";
  return `${userId}/legacy/${digest}.${extension}`;
}

async function verifyStoredImage(path: string, expected: Blob) {
  const { data, error } = await getClient()
    .storage.from(IMAGE_BUCKET)
    .download(path);
  throwIfError(error);
  if (!data || data.size !== expected.size) {
    throw new Error(`Storage 이미지 크기 검증에 실패했습니다: ${path}`);
  }

  const [expectedHash, actualHash] = await Promise.all([
    sha256(await expected.arrayBuffer()),
    sha256(await data.arrayBuffer()),
  ]);
  if (expectedHash !== actualHash) {
    throw new Error(`Storage 이미지 내용 검증에 실패했습니다: ${path}`);
  }
}

async function findLegacyResource(
  userId: string,
  legacyId: string
): Promise<ResourceRow | null> {
  const { data, error } = await getClient()
    .from("resources")
    .select("*")
    .eq("user_id", userId)
    .eq("legacy_id", legacyId)
    .maybeSingle();
  throwIfError(error);
  return data;
}

function verifyLegacyResource(
  row: ResourceRow,
  legacyId: string,
  resource: Resource,
  categoryId: string,
  imagePath: string | null
) {
  if (
    row.legacy_id !== legacyId ||
    row.title !== resource.title ||
    row.description !== resource.description ||
    row.url !== resource.url ||
    row.type !== resource.type ||
    row.favorite !== resource.favorite ||
    row.category_id !== categoryId ||
    row.image_path !== imagePath
  ) {
    throw new Error(
      `기존 자료 "${resource.title}"의 이전 항목과 내용이 달라 중단했습니다. 원본 localStorage 자료는 보존되어 있습니다.`
    );
  }
}

async function reconcileExistingMigration(
  userId: string,
  originalSource: LegacyStorageValues,
  snapshot: LegacySnapshot,
  categories: CategoryRow[],
  rows: ResourceRow[],
  status: Extract<MigrationStatus, { state: "available" }>
): Promise<MigrationStatus> {
  const failures: string[] = [];
  const categoriesByName = new Map<string, CategoryRow[]>();
  for (const category of categories) {
    const key = category.name.toLocaleLowerCase();
    categoriesByName.set(key, [...(categoriesByName.get(key) || []), category]);
  }

  for (const name of snapshot.categories) {
    const matches = categoriesByName.get(name.toLocaleLowerCase()) || [];
    if (matches.length !== 1 || matches[0].user_id !== userId) {
      failures.push(`카테고리 "${name}"를 현재 계정에서 유일하게 확인하지 못했습니다.`);
    }
  }

  for (const resource of snapshot.resources) {
    const legacyId = `localStorage:${resource.id}`;
    const matches = rows.filter((row) => row.legacy_id === legacyId);
    if (matches.length !== 1) {
      failures.push(
        matches.length === 0
          ? `자료 "${resource.title}"의 legacy_id를 현재 계정에서 찾지 못했습니다.`
          : `자료 "${resource.title}"의 legacy_id가 현재 계정에 중복되어 있습니다.`
      );
      continue;
    }

    const row = matches[0];
    const categoryMatches =
      categoriesByName.get(resource.category.toLocaleLowerCase()) || [];
    if (row.user_id !== userId || categoryMatches.length !== 1) {
      failures.push(`자료 "${resource.title}"의 계정 또는 카테고리를 검증하지 못했습니다.`);
      continue;
    }

    try {
      const expectedBlob = resource.image
        ? parseImageDataUrl(resource.image)
        : null;
      const expectedPath = expectedBlob
        ? await legacyImagePath(userId, legacyId, expectedBlob)
        : null;
      verifyLegacyResource(
        row,
        legacyId,
        resource,
        categoryMatches[0].id,
        expectedPath
      );
      if (expectedBlob && expectedPath) {
        await verifyStoredImage(expectedPath, expectedBlob);
      }
    } catch (error) {
      failures.push(
        error instanceof Error
          ? error.message
          : `자료 "${resource.title}"의 내용을 검증하지 못했습니다.`
      );
    }
  }

  const currentSource = readLegacyStorageValues();
  if (
    currentSource.resources !== originalSource.resources ||
    currentSource.categories !== originalSource.categories
  ) {
    failures.push("대조 중 원본 localStorage 자료가 변경되었습니다.");
  }

  if (failures.length > 0) {
    return {
      ...status,
      verificationMessage: `${failures.join(" ")} 완료 표식은 저장하지 않았습니다.`,
    };
  }

  const marker: MigrationMarker = {
    state: "completed",
    userId,
    completedAt: new Date().toISOString(),
    resourceCount: snapshot.resources.length,
    imageCount: snapshot.resources.filter((item) => item.image).length,
  };
  const serializedMarker = JSON.stringify(marker);
  try {
    localStorage.setItem(MIGRATION_KEY, serializedMarker);
    if (
      localStorage.getItem(MIGRATION_KEY) !== serializedMarker ||
      inspectLegacyMigration().state !== "completed"
    ) {
      throw new Error("브라우저 완료 표식을 다시 확인하지 못했습니다.");
    }
  } catch (error) {
    return {
      ...status,
      verificationMessage:
        error instanceof Error
          ? `Supabase 자료는 확인했지만 완료 표식을 저장하지 못했습니다. ${error.message}`
          : "Supabase 자료는 확인했지만 완료 표식을 저장하지 못했습니다.",
    };
  }

  return { state: "completed" };
}

async function migrateOneResource(
  userId: string,
  resource: Resource,
  categoryId: string
) {
  const client = getClient();
  const legacyId = `localStorage:${resource.id}`;
  const expectedBlob = resource.image ? parseImageDataUrl(resource.image) : null;
  const expectedPath = expectedBlob
    ? await legacyImagePath(userId, legacyId, expectedBlob)
    : null;
  const existing = await findLegacyResource(userId, legacyId);

  if (existing) {
    verifyLegacyResource(
      existing,
      legacyId,
      resource,
      categoryId,
      expectedPath
    );
    if (expectedBlob && expectedPath) {
      await verifyStoredImage(expectedPath, expectedBlob);
    }
    return;
  }

  if (expectedBlob && expectedPath) {
    const { error } = await client.storage.from(IMAGE_BUCKET).upload(
      expectedPath,
      expectedBlob,
      {
        cacheControl: "3600",
        contentType: expectedBlob.type,
        upsert: true,
      }
    );
    throwIfError(error);
  }

  const insert: ResourceInsert = {
    id: crypto.randomUUID(),
    user_id: userId,
    category_id: categoryId,
    title: resource.title,
    description: resource.description,
    url: resource.url,
    type: resource.type,
    favorite: resource.favorite,
    image_path: expectedPath,
    legacy_id: legacyId,
  };
  const { error: insertError } = await client.from("resources").insert(insert);

  if (insertError && insertError.code !== "23505") {
    throw new Error(insertError.message);
  }

  const persisted = await findLegacyResource(userId, legacyId);
  if (!persisted) {
    throw new Error(
      insertError?.message || `자료 "${resource.title}"을 확인할 수 없습니다.`
    );
  }
  verifyLegacyResource(
    persisted,
    legacyId,
    resource,
    categoryId,
    expectedPath
  );
  if (expectedBlob && expectedPath) {
    await verifyStoredImage(expectedPath, expectedBlob);
  }
}

async function verifyMigrationRows(userId: string, resources: Resource[]) {
  const expectedIds = resources.map((item) => `localStorage:${item.id}`);
  const verifiedIds = new Set<string>();

  for (let index = 0; index < expectedIds.length; index += 100) {
    const batch = expectedIds.slice(index, index + 100);
    const { data, error } = await getClient()
      .from("resources")
      .select("legacy_id")
      .eq("user_id", userId)
      .in("legacy_id", batch);
    throwIfError(error);
    for (const row of requireData(data, "이전 자료를 검증하지 못했습니다.")) {
      if (row.legacy_id) verifiedIds.add(row.legacy_id);
    }
  }

  if (verifiedIds.size !== expectedIds.length) {
    throw new Error(
      `자료 개수 검증에 실패했습니다. 예상 ${expectedIds.length}개, 확인 ${verifiedIds.size}개입니다.`
    );
  }
}

async function runLegacyMigration(
  userId: string,
  onProgress: (progress: MigrationProgress) => void
): Promise<MigrationResult> {
  const status = inspectLegacyMigration();
  if (status.state !== "available") {
    if (status.state === "invalid") {
      throw new Error(status.message);
    }
    if (status.state === "completed") {
      return { resourceCount: 0, imageCount: 0 };
    }
    throw new Error("이전할 기존 브라우저 자료가 없습니다.");
  }

  const lock = claimMigrationLock(userId);
  try {
    const originalSource = readLegacyStorageValues();
    const snapshot = parseLegacySnapshot(originalSource);
    const categoryByName = new Map<string, CategoryRow>();
    for (const name of snapshot.categories) {
      const category = await ensureCategory(userId, name);
      categoryByName.set(name.toLocaleLowerCase(), category);
    }

    let completed = 0;
    onProgress({ completed, total: snapshot.resources.length });
    for (const resource of snapshot.resources) {
      refreshMigrationLock(lock);
      const category = categoryByName.get(resource.category.toLocaleLowerCase());
      if (!category) {
        throw new Error(`카테고리 "${resource.category}"을 준비하지 못했습니다.`);
      }
      await migrateOneResource(userId, resource, category.id);
      completed += 1;
      onProgress({ completed, total: snapshot.resources.length });
    }

    await verifyMigrationRows(userId, snapshot.resources);
    const verifiedCategories = await fetchCategories(userId);
    const categoryNames = new Set(
      verifiedCategories.map((category) => category.name.toLocaleLowerCase())
    );
    if (
      snapshot.categories.some(
        (name) => !categoryNames.has(name.toLocaleLowerCase())
      )
    ) {
      throw new Error(
        "카테고리 검증에 실패했습니다. 이전 완료로 표시하지 않았습니다."
      );
    }

    const currentSource = readLegacyStorageValues();
    if (
      currentSource.resources !== originalSource.resources ||
      currentSource.categories !== originalSource.categories
    ) {
      throw new Error(
        "이전 중 원본 localStorage 자료가 변경되어 완료 처리를 보류했습니다. 다시 시도해 주세요."
      );
    }

    refreshMigrationLock(lock);
    const imageCount = snapshot.resources.filter((item) => item.image).length;
    const marker: MigrationMarker = {
      state: "completed",
      userId,
      completedAt: new Date().toISOString(),
      resourceCount: snapshot.resources.length,
      imageCount,
    };
    localStorage.setItem(MIGRATION_KEY, JSON.stringify(marker));

    return { resourceCount: snapshot.resources.length, imageCount };
  } finally {
    releaseMigrationLock(lock);
  }
}

export async function migrateLegacyData(
  userId: string,
  onProgress: (progress: MigrationProgress) => void
): Promise<MigrationResult> {
  if (typeof navigator === "undefined" || !("locks" in navigator)) {
    return runLegacyMigration(userId, onProgress);
  }

  return navigator.locks.request(
    "moamoa-local-migration",
    { mode: "exclusive", ifAvailable: true },
    (lock) => {
      if (!lock) {
        throw new Error("이 브라우저의 다른 탭에서 자료를 이전하고 있습니다.");
      }
      return runLegacyMigration(userId, onProgress);
    }
  );
}
