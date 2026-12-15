
import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  Heart,
  Pencil,
  Trash2,
  X,
  ImagePlus,
  Link as LinkIcon,
  FileText,
  FileUp,
  Download,
  Lightbulb,
  Folder,
  LayoutGrid,
  LogOut,
  RotateCcw,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import ThemeToggle, { type Theme } from "./ThemeToggle";
import {
  createCategory,
  deleteCategory as deleteCategoryFromDatabase,
  deleteResource,
  downloadResourceDocument,
  inspectLegacyMigration,
  loadArchive,
  migrateLegacyData,
  permanentlyDeleteResource,
  renameCategory,
  restoreResource,
  saveResource,
  toggleResourceFavorite,
  type ArchiveCategory,
  type ArchiveResource,
  type MigrationProgress,
  type MigrationStatus,
  TRASH_RETENTION_DAYS,
} from "./data/archiveRepository";
import type { Resource } from "./types";
import "./App.css";

type ResourceSortOption = "newest" | "oldest" | "title" | "favorites";
const RESOURCES_PER_PAGE = 9;

function formatFileSize(size: number) {
  if (size < 1024) return `${size}B`;
  if (size < 1024 * 1024) return `${Math.ceil(size / 1024)}KB`;
  return `${(size / (1024 * 1024)).toFixed(1)}MB`;
}

function ArchiveApp({
  user,
  onSignOut,
  theme,
  onToggleTheme,
}: {
  user: User;
  onSignOut: () => Promise<void>;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [resources, setResources] = useState<ArchiveResource[]>([]);
  const [trashResources, setTrashResources] = useState<ArchiveResource[]>([]);
  const [categories, setCategories] = useState<ArchiveCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [imageWarnings, setImageWarnings] = useState<string[]>([]);
  const [migrationStatus, setMigrationStatus] = useState<MigrationStatus>({
    state: "none",
  });
  const [migrationDismissed, setMigrationDismissed] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationError, setMigrationError] = useState("");
  const [migrationProgress, setMigrationProgress] =
    useState<MigrationProgress | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("전체");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortOption, setSortOption] =
    useState<ResourceSortOption>("newest");
  const [currentPage, setCurrentPage] = useState(1);
  const [displayMode, setDisplayMode] = useState<"auto" | "pc" | "mobile">(
    "auto"
  );
  const [showFavorites, setShowFavorites] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState("LINK");
  const [image, setImage] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentName, setDocumentName] = useState("");
  const [documentExtension, setDocumentExtension] = useState("");
  const [documentSize, setDocumentSize] = useState(0);
  const [removeExistingDocument, setRemoveExistingDocument] =
    useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const snapshot = await loadArchive(user.id);
      setCategories(snapshot.categories);
      setResources(snapshot.resources);
      setTrashResources(snapshot.trashResources);
      setMigrationStatus(snapshot.migrationStatus);
      setImageWarnings(snapshot.imageWarnings);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Supabase에서 자료를 불러오지 못했습니다."
      );
    } finally {
      setIsLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadData();
    }, 55 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    if (imageFile && image.startsWith("blob:")) {
      return () => URL.revokeObjectURL(image);
    }
  }, [image, imageFile]);

  const resetForm = (defaultCategory = categories[0]?.name || "") => {
    setTitle("");
    setDescription("");
    setUrl("");
    setCategory(defaultCategory);
    setType("LINK");
    setImage("");
    setImageFile(null);
    setRemoveExistingImage(false);
    setDocumentFile(null);
    setDocumentName("");
    setDocumentExtension("");
    setDocumentSize(0);
    setRemoveExistingDocument(false);
    setEditingId(null);
  };

  const openAddModal = () => {
    const defaultCategory =
      !showFavorites &&
      categories.some((item) => item.name === selectedCategory)
        ? selectedCategory
        : categories[0]?.name || "";
    resetForm(defaultCategory);
    setShowModal(true);
  };

  const openEditModal = (resource: Resource) => {
    setEditingId(resource.id);
    setTitle(resource.title);
    setDescription(resource.description);
    setUrl(resource.url);
    setCategory(resource.category);
    setType(resource.type);
    setImage(resource.image || "");
    setImageFile(null);
    setRemoveExistingImage(false);
    setDocumentFile(null);
    setDocumentName(resource.documentName || "");
    setDocumentExtension(resource.documentExtension || "");
    setDocumentSize(resource.documentSize || 0);
    setRemoveExistingDocument(false);
    setShowModal(true);
  };

  const handleImageChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("이미지 파일만 업로드할 수 있습니다.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      alert("이미지는 2MB 이하만 업로드할 수 있습니다.");
      return;
    }

    setImage(URL.createObjectURL(file));
    setImageFile(file);
    setRemoveExistingImage(false);
    event.target.value = "";
  };

  const handleDocumentChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    if (
      !["pdf", "ppt", "pptx", "doc", "docx", "hwp", "hwpx"].includes(
        extension
      )
    ) {
      alert(
        "PDF, PPT/PPTX, DOC/DOCX, HWP/HWPX 파일만 업로드할 수 있습니다."
      );
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      alert("문서 파일은 20MB 이하만 업로드할 수 있습니다.");
      return;
    }

    setDocumentFile(file);
    setDocumentName(file.name);
    setDocumentExtension(extension);
    setDocumentSize(file.size);
    setRemoveExistingDocument(false);
    setType("DOCUMENT");
    event.target.value = "";
  };

  const handleSave = async () => {
    setActionError("");
    setActionNotice("");

    if (!title.trim()) {
      setActionError("제목을 입력해 주세요.");
      return;
    }

    if (!category) {
      setActionError("먼저 카테고리를 추가해 주세요.");
      return;
    }

    setIsSaving(true);
    try {
      const existing = editingId
        ? resources.find((item) => item.id === editingId) || null
        : null;
      if (editingId && !existing) {
        throw new Error("수정할 자료를 찾지 못했습니다. 목록을 새로고침해 주세요.");
      }
      const result = await saveResource(
        user.id,
        { title, description, url, category, type },
        categories,
        existing,
        imageFile,
        removeExistingImage,
        documentFile,
        removeExistingDocument
      );

      setResources((prev) =>
        existing
          ? prev.map((item) =>
              item.id === existing.id ? result.resource : item
            )
          : [result.resource, ...prev]
      );
      if (!existing) setCurrentPage(1);
      if (result.warning) setActionError(result.warning);
      setShowModal(false);
      resetForm();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "자료를 저장하지 못했습니다."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (
      !window.confirm(
        `자료를 휴지통으로 이동할까요? ${TRASH_RETENTION_DAYS}일 후 자동으로 영구 삭제됩니다.`
      )
    ) {
      return;
    }
    setActionError("");
    setActionNotice("");
    try {
      const resource = resources.find((item) => item.id === id);
      const deletedAt = await deleteResource(user.id, id);
      setResources((prev) => prev.filter((item) => item.id !== id));
      if (resource) {
        setTrashResources((prev) => [
          { ...resource, deletedAt },
          ...prev.filter((item) => item.id !== id),
        ]);
      }
      setActionNotice("자료를 휴지통으로 이동했습니다.");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "자료를 삭제하지 못했습니다."
      );
    }
  };

  const handleRestore = async (resource: ArchiveResource) => {
    setActionError("");
    setActionNotice("");
    try {
      await restoreResource(user.id, resource.id);
      setTrashResources((prev) =>
        prev.filter((item) => item.id !== resource.id)
      );
      setResources((prev) => [
        { ...resource, deletedAt: null },
        ...prev.filter((item) => item.id !== resource.id),
      ]);
      setActionNotice(`"${resource.title}" 자료를 복구했습니다.`);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "자료를 복구하지 못했습니다."
      );
    }
  };

  const handlePermanentDelete = async (resource: ArchiveResource) => {
    if (
      !window.confirm(
        `"${resource.title}" 자료를 영구 삭제할까요? 이 작업은 되돌릴 수 없습니다.`
      )
    ) {
      return;
    }
    setActionError("");
    setActionNotice("");
    try {
      const warning = await permanentlyDeleteResource(user.id, resource.id);
      setTrashResources((prev) =>
        prev.filter((item) => item.id !== resource.id)
      );
      if (warning) {
        setActionError(warning);
      } else {
        setActionNotice(`"${resource.title}" 자료를 영구 삭제했습니다.`);
      }
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "자료를 영구 삭제하지 못했습니다."
      );
    }
  };

  const handleDocumentDownload = async (
    resource: ArchiveResource
  ) => {
    setActionError("");
    setActionNotice("");
    try {
      await downloadResourceDocument(user.id, resource);
      setActionNotice(`"${resource.documentName}" 문서 다운로드를 시작했습니다.`);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "문서를 다운로드하지 못했습니다."
      );
    }
  };

  const toggleFavorite = async (resource: ArchiveResource) => {
    setActionError("");
    try {
      const favorite = await toggleResourceFavorite(user.id, resource);
      setResources((prev) =>
        prev.map((item) =>
          item.id === resource.id ? { ...item, favorite } : item
        )
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "즐겨찾기를 변경하지 못했습니다."
      );
    }
  };

  const addCategory = async () => {
    const newCategory = prompt("추가할 카테고리 이름을 입력하세요.");
    if (!newCategory?.trim()) return;
    const trimmed = newCategory.trim();
    if (
      trimmed === "전체" ||
      categories.some(
        (item) => item.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase()
      )
    ) {
      setActionError("이미 존재하는 카테고리입니다.");
      return;
    }

    setActionError("");
    try {
      const created = await createCategory(user.id, trimmed);
      setCategories((prev) => [...prev, created]);
      setCategory(created.name);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "카테고리를 추가하지 못했습니다."
      );
    }
  };

  const editCategory = async (target: ArchiveCategory) => {
    const newName = prompt(
      `"${target.name}" 카테고리의 새 이름을 입력하세요.`,
      target.name
    );
    if (!newName?.trim()) return;
    const trimmed = newName.trim();
    if (
      trimmed === "전체" ||
      categories.some(
        (item) =>
          item.id !== target.id &&
          item.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase()
      )
    ) {
      setActionError("이미 존재하는 카테고리 이름입니다.");
      return;
    }

    setActionError("");
    try {
      const updated = await renameCategory(user.id, target.id, trimmed);
      setCategories((prev) =>
        prev.map((item) => (item.id === target.id ? updated : item))
      );
      setResources((prev) =>
        prev.map((item) =>
          item.categoryId === target.id
            ? { ...item, category: updated.name }
            : item
        )
      );
      setTrashResources((prev) =>
        prev.map((item) =>
          item.categoryId === target.id
            ? { ...item, category: updated.name }
            : item
        )
      );
      if (selectedCategory === target.name) setSelectedCategory(updated.name);
      if (category === target.name) setCategory(updated.name);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "카테고리를 수정하지 못했습니다."
      );
    }
  };

  const handleDeleteCategory = async (target: ArchiveCategory) => {
    const hasResources = [...resources, ...trashResources].some(
      (item) => item.categoryId === target.id
    );
    const fallback = categories.find((item) => item.id !== target.id);
    const message = hasResources
      ? `"${target.name}" 카테고리를 삭제할까요?\n해당 자료는 '${fallback?.name || "기본 카테고리"}'로 이동합니다.`
      : `"${target.name}" 카테고리를 삭제할까요?`;
    if (!window.confirm(message)) return;

    setActionError("");
    try {
      const fallbackCategory = await deleteCategoryFromDatabase(
        user.id,
        target,
        categories
      );
      setCategories((prev) => [
        ...prev.filter((item) => item.id !== target.id),
        ...(fallbackCategory &&
        !prev.some((item) => item.id === fallbackCategory.id)
          ? [fallbackCategory]
          : []),
      ]);
      setResources((prev) =>
        prev.map((item) =>
          item.categoryId === target.id && fallbackCategory
            ? {
                ...item,
                categoryId: fallbackCategory.id,
                category: fallbackCategory.name,
              }
            : item
        )
      );
      setTrashResources((prev) =>
        prev.map((item) =>
            item.categoryId === target.id && fallbackCategory
              ? {
                  ...item,
                  categoryId: fallbackCategory.id,
                  category: fallbackCategory.name,
                }
              : item
        )
      );
      if (selectedCategory === target.name) {
        setSelectedCategory("전체");
        setCurrentPage(1);
      }
      if (category === target.name) {
        setCategory(fallbackCategory?.name || "");
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "카테고리를 삭제하지 못했습니다."
      );
    }
  };

  const handleMigrateLegacyData = async () => {
    setMigrationBusy(true);
    setMigrationError("");
    setMigrationProgress(null);
    try {
      const result = await migrateLegacyData(user.id, setMigrationProgress);
      setMigrationStatus({ state: "completed" });
      setMigrationDismissed(false);
      setActionNotice(
        `기존 자료 ${result.resourceCount}개와 이미지 ${result.imageCount}개를 확인하고 이전했습니다. 원본 localStorage 자료는 보존했습니다.`
      );
      await loadData();
    } catch (error) {
      setMigrationError(
        error instanceof Error ? error.message : "기존 자료 이전에 실패했습니다."
      );
      setMigrationStatus(inspectLegacyMigration());
    } finally {
      setMigrationBusy(false);
      setMigrationProgress(null);
    }
  };

  const visibleResources = showTrash ? trashResources : resources;
  const filteredResources = visibleResources.filter((resource) => {
    const matchesCategory =
      selectedCategory === "전체" ||
      resource.category === selectedCategory;

    const matchesFavorite =
      !showFavorites || resource.favorite;

    const matchesSearch =
      resource.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      resource.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      resource.category.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesCategory && matchesFavorite && matchesSearch;
  });
  const sortedResources = [...filteredResources].sort((a, b) => {
    const newestFirst =
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

    switch (sortOption) {
      case "oldest":
        return -newestFirst;
      case "title":
        return a.title.localeCompare(b.title, "ko", { sensitivity: "base" });
      case "favorites":
        return Number(b.favorite) - Number(a.favorite) || newestFirst;
      case "newest":
        return newestFirst;
    }
  });
  const pageCount = Math.ceil(sortedResources.length / RESOURCES_PER_PAGE);
  const displayedPage = Math.min(currentPage, Math.max(pageCount, 1));
  const paginatedResources = sortedResources.slice(
    (displayedPage - 1) * RESOURCES_PER_PAGE,
    displayedPage * RESOURCES_PER_PAGE
  );
  const pageWindowStart = Math.max(
    1,
    Math.min(displayedPage - 2, pageCount - 4)
  );
  const pageWindowEnd = Math.min(pageCount, pageWindowStart + 4);
  const pageNumbers = Array.from(
    { length: Math.max(0, pageWindowEnd - pageWindowStart + 1) },
    (_, index) => pageWindowStart + index
  );
  const categoryResourceCounts = new Map<string, number>();
  for (const resource of resources) {
    categoryResourceCounts.set(
      resource.categoryId,
      (categoryResourceCounts.get(resource.categoryId) || 0) + 1
    );
  }

  const getTypeIcon = (resourceType: string) => {
    if (resourceType === "LINK") return <LinkIcon size={16} />;
    if (resourceType === "DOCUMENT") return <FileText size={16} />;
    return <Lightbulb size={16} />;
  };

  if (isLoading) {
    return (
      <div className="auth-page">
        <ThemeToggle
          theme={theme}
          onToggle={onToggleTheme}
          className="auth-theme-toggle"
        />
        <div className="auth-loading" role="status">
          계정 자료를 불러오고 있습니다.
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="auth-page">
        <ThemeToggle
          theme={theme}
          onToggle={onToggleTheme}
          className="auth-theme-toggle"
        />
        <section className="auth-card">
          <div className="auth-brand">
            <div className="logo-icon">M</div>
            <span>MOAMOA</span>
          </div>
          <h1>자료를 불러오지 못했습니다</h1>
          <p className="auth-message auth-error" role="alert">
            {loadError}
          </p>
          <div className="load-error-actions">
            <button className="save-button" onClick={() => void loadData()}>
              다시 시도
            </button>
            <button className="cancel-button" onClick={onSignOut}>
              로그아웃
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className={
        displayMode === "auto" ? "app" : `app app-layout-${displayMode}`
      }
    >
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-icon">M</div>
          <span>MOAMOA</span>
        </div>

        <div className="sidebar-section">
          <p className="sidebar-label">WORKSPACE</p>

          <button
            className={`sidebar-menu ${
              !showFavorites && !showTrash ? "active" : ""
            }`}
            onClick={() => {
              setShowFavorites(false);
              setShowTrash(false);
              setSelectedCategory("전체");
              setCurrentPage(1);
            }}
          >
            <LayoutGrid size={18} />
            <span className="sidebar-menu-label">전체 자료</span>
            <span className="category-count">{resources.length}</span>
          </button>

          <button
            className={`sidebar-menu ${
              showFavorites && !showTrash ? "active" : ""
            }`}
            onClick={() => {
              setShowFavorites(true);
              setShowTrash(false);
              setCurrentPage(1);
            }}
          >
            <Heart size={18} />
            <span>즐겨찾기</span>
          </button>

          <button
            className={`sidebar-menu ${showTrash ? "active" : ""}`}
            onClick={() => {
              setShowFavorites(false);
              setShowTrash(true);
              setSelectedCategory("전체");
              setCurrentPage(1);
            }}
          >
            <Trash2 size={18} />
            <span className="sidebar-menu-label">휴지통</span>
            <span className="category-count">{trashResources.length}</span>
          </button>
        </div>

        <div className="sidebar-section">
          <div className="category-heading">
            <p className="sidebar-label">CATEGORIES</p>
            <button
              className="category-add"
              onClick={addCategory}
              title="카테고리 추가"
            >
              <Plus size={16} />
            </button>
          </div>

          {categories.map((item) => (
              <div className="category-row" key={item.id}>
                <button
                  className={`sidebar-menu category-select ${
                    selectedCategory === item.name &&
                    !showFavorites &&
                    !showTrash
                      ? "active"
                      : ""
                  }`}
                  onClick={() => {
                    setSelectedCategory(item.name);
                    setShowFavorites(false);
                    setShowTrash(false);
                    setCurrentPage(1);
                  }}
                >
                  <Folder size={17} />
                  <span className="sidebar-menu-label" translate="no">
                    {item.name}
                  </span>
                  <span className="category-count">
                    {categoryResourceCounts.get(item.id) || 0}
                  </span>
                </button>

                <div className="category-actions">
                  <button
                    title="카테고리 수정"
                    onClick={() => void editCategory(item)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    title="카테고리 삭제"
                    onClick={() => void handleDeleteCategory(item)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
          ))}
        </div>

        <div className="account-panel">
          <p className="sidebar-label">SIGNED IN</p>
          <p className="account-email" title={user.email || undefined}>
            {user.email || "로그인 사용자"}
          </p>
          <button className="account-logout" onClick={onSignOut}>
            <LogOut size={16} />
            로그아웃
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">내 자료 보관함</div>
          <div className="topbar-actions">
            <label className="display-mode-control">
              <span>화면</span>
              <select
                aria-label="화면 모드"
                value={displayMode}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "auto" || value === "pc" || value === "mobile") {
                    setDisplayMode(value);
                  }
                }}
              >
                <option value="auto">자동</option>
                <option value="pc">PC</option>
                <option value="mobile">모바일</option>
              </select>
            </label>
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            {!showTrash && (
              <button className="add-button" onClick={openAddModal}>
                <Plus size={18} />
                자료 추가
              </button>
            )}
          </div>
        </header>

        <section className="content-area">
          <div className="page-heading">
            <div>
              <p className="eyebrow">MY ARCHIVE</p>
              <h1>
                {showTrash
                  ? "휴지통"
                  : showFavorites
                    ? "즐겨찾기"
                    : selectedCategory === "전체"
                      ? "내 자료 모아보기"
                      : <span translate="no">{selectedCategory}</span>}
              </h1>
              <p className="page-description">
                {showTrash
                  ? `삭제한 자료는 ${TRASH_RETENTION_DAYS}일 동안 보관됩니다.`
                  : "흩어진 정보를 모아, 필요할 때 쉽게 찾아보세요."}
              </p>
            </div>
          </div>

          {actionError && (
            <div className="archive-alert archive-alert-error" role="alert">
              {actionError}
            </div>
          )}
          {actionNotice && (
            <div className="archive-alert archive-alert-notice" role="status">
              {actionNotice}
            </div>
          )}
          {imageWarnings.length > 0 && (
            <div className="archive-alert archive-alert-warning" role="alert">
              이미지 또는 휴지통 정리 중 문제가 발생했습니다:{" "}
              {imageWarnings.join(" ")}
            </div>
          )}

          {migrationStatus.state === "available" && !migrationDismissed && (
            <div className="migration-banner">
              <div>
                <strong>이 브라우저에 기존 자료가 있습니다.</strong>
                <p>
                  자료 {migrationStatus.resourceCount}개 · 이미지{" "}
                  {migrationStatus.imageCount}개를 현재 계정으로 이전합니다.
                  검증이 끝나기 전까지 원본은 삭제되지 않습니다.
                </p>
                {migrationStatus.verificationMessage && (
                  <p className="migration-error" role="alert">
                    {migrationStatus.verificationMessage}
                  </p>
                )}
                {migrationProgress && (
                  <p className="migration-progress">
                    자료 확인 중 {migrationProgress.completed}/
                    {migrationProgress.total}
                  </p>
                )}
                {migrationError && (
                  <p className="migration-error" role="alert">
                    {migrationError}
                  </p>
                )}
              </div>
              <div className="migration-actions">
                <button
                  className="save-button"
                  onClick={() => void handleMigrateLegacyData()}
                  disabled={migrationBusy}
                >
                  {migrationBusy ? "검증 및 이전 중..." : "이 계정으로 이전"}
                </button>
                <button
                  className="cancel-button"
                  onClick={() => setMigrationDismissed(true)}
                  disabled={migrationBusy}
                >
                  나중에
                </button>
              </div>
            </div>
          )}
          {migrationStatus.state === "invalid" && (
            <div className="archive-alert archive-alert-warning" role="alert">
              {migrationStatus.message}
            </div>
          )}

          <div className="search-area">
            <Search size={19} />
            <input
              type="text"
              placeholder={
                showTrash
                  ? "휴지통 자료를 검색하세요."
                  : "자료 제목이나 내용을 검색하세요."
              }
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="resource-list-controls">
            <div className="resource-count">
              {showTrash
                ? `휴지통 ${filteredResources.length}개`
                : `총 ${filteredResources.length}개의 자료`}
            </div>
            <label className="sort-control">
              <span>정렬</span>
              <select
                aria-label="자료 정렬"
                value={sortOption}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    value === "newest" ||
                    value === "oldest" ||
                    value === "title" ||
                    value === "favorites"
                  ) {
                    setSortOption(value);
                    setCurrentPage(1);
                  }
                }}
              >
                <option value="newest">최신순</option>
                <option value="oldest">오래된순</option>
                <option value="title">제목순</option>
                <option value="favorites">즐겨찾기순</option>
              </select>
            </label>
          </div>

          {filteredResources.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <Folder size={30} />
              </div>
              <h3>{showTrash ? "휴지통이 비어 있어요." : "아직 자료가 없어요."}</h3>
              <p>
                {showTrash
                  ? "삭제한 자료는 7일 동안 이곳에 보관됩니다."
                  : "새로운 자료를 추가해 보세요!"}
              </p>
              {!showTrash && (
                <button className="add-button" onClick={openAddModal}>
                  <Plus size={17} />
                  자료 추가하기
                </button>
              )}
            </div>
          ) : (
            <div className="resource-grid">
              {paginatedResources.map((resource) => (
                <article className="resource-card" key={resource.id}>
                  {resource.image && (
                    <img
                      src={resource.image}
                      alt={resource.title}
                      className="resource-image"
                    />
                  )}

                  <div className="card-top">
                    <span className="resource-type">
                      {getTypeIcon(resource.type)}
                      {resource.type === "LINK"
                        ? "LINK"
                        : resource.type === "DOCUMENT"
                          ? "DOCUMENT"
                          : "IDEA"}
                    </span>

                    {!showTrash && (
                      <button
                        className={`favorite-button ${
                          resource.favorite ? "favorited" : ""
                        }`}
                        onClick={() => void toggleFavorite(resource)}
                        title="즐겨찾기"
                      >
                        <Heart
                          size={18}
                          fill={resource.favorite ? "currentColor" : "none"}
                        />
                      </button>
                    )}
                  </div>

                  <div className="card-content">
                    <span className="card-category" translate="no">
                      {resource.category}
                    </span>
                    <h3>{resource.title}</h3>
                    <p>{resource.description || "설명이 없습니다."}</p>
                    {resource.documentPath && resource.documentName && (
                      <div className="document-file">
                        <FileText size={18} />
                        <div className="document-file-info">
                          <span className="document-file-name">
                            {resource.documentName}
                          </span>
                          <span className="document-file-meta">
                            {resource.documentExtension?.toUpperCase() || "DOC"} ·{" "}
                            {formatFileSize(resource.documentSize || 0)}
                          </span>
                        </div>
                        {!showTrash && (
                          <button
                            type="button"
                            className="document-download-button"
                            onClick={() =>
                              void handleDocumentDownload(resource)
                            }
                            title="문서 다운로드"
                          >
                            <Download size={15} />
                          </button>
                        )}
                      </div>
                    )}
                    {showTrash && resource.deletedAt && (
                      <p className="trash-expiry">
                        삭제됨{" "}
                        {new Date(resource.deletedAt).toLocaleDateString(
                          "ko-KR"
                        )}
                        {" · "}
                        {new Date(
                          new Date(resource.deletedAt).getTime() +
                            TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000
                        ).toLocaleDateString("ko-KR")}
                        {" 자동 삭제 예정"}
                      </p>
                    )}

                    {resource.url && (
                      <a
                        className="resource-link"
                        href={
                          resource.url.startsWith("http")
                            ? resource.url
                            : `https://${resource.url}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <LinkIcon size={14} />
                        링크 열기
                      </a>
                    )}
                  </div>

                  <div className="card-actions">
                    {showTrash ? (
                      <>
                        <button onClick={() => void handleRestore(resource)}>
                          <RotateCcw size={15} />
                          복구
                        </button>
                        <button
                          className="delete-action"
                          onClick={() => void handlePermanentDelete(resource)}
                        >
                          <Trash2 size={15} />
                          영구 삭제
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => openEditModal(resource)}>
                          <Pencil size={15} />
                          수정
                        </button>
                        <button
                          className="delete-action"
                          onClick={() => void handleDelete(resource.id)}
                        >
                          <Trash2 size={15} />
                          삭제
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {pageCount > 1 && (
            <nav className="pagination" aria-label="자료 페이지 선택">
              <button
                type="button"
                aria-label="이전 페이지"
                disabled={displayedPage === 1}
                onClick={() => setCurrentPage(displayedPage - 1)}
              >
                이전
              </button>
              {pageWindowStart > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="페이지 1"
                    onClick={() => setCurrentPage(1)}
                  >
                    1
                  </button>
                  {pageWindowStart > 2 && (
                    <span className="pagination-ellipsis" aria-hidden="true">
                      …
                    </span>
                  )}
                </>
              )}
              {pageNumbers.map((pageNumber) => (
                <button
                  type="button"
                  key={pageNumber}
                  aria-label={`페이지 ${pageNumber}`}
                  aria-current={
                    pageNumber === displayedPage ? "page" : undefined
                  }
                  onClick={() => setCurrentPage(pageNumber)}
                >
                  {pageNumber}
                </button>
              ))}
              {pageWindowEnd < pageCount && (
                <>
                  {pageWindowEnd < pageCount - 1 && (
                    <span className="pagination-ellipsis" aria-hidden="true">
                      …
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`페이지 ${pageCount}`}
                    onClick={() => setCurrentPage(pageCount)}
                  >
                    {pageCount}
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label="다음 페이지"
                disabled={displayedPage === pageCount}
                onClick={() => setCurrentPage(displayedPage + 1)}
              >
                다음
              </button>
            </nav>
          )}
        </section>
      </main>

      {showModal && (
        <div
          className="modal-overlay"
          onClick={() => {
            setShowModal(false);
            resetForm();
          }}
        >
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>{editingId ? "자료 수정하기" : "새 자료 추가하기"}</h2>
              <button
                className="modal-close"
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
              >
                <X size={21} />
              </button>
            </div>

            <div className="modal-body">
              <label>자료 제목 *</label>
              <input
                type="text"
                placeholder="자료 제목을 입력하세요."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <label>간단한 설명</label>
              <textarea
                placeholder="자료에 대한 설명을 입력하세요."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />

              <label>링크 주소</label>
              <input
                type="text"
                placeholder="https://example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />

              <label>카테고리</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories
                  .map((item) => (
                    <option key={item.id} value={item.name} translate="no">
                      {item.name}
                    </option>
                  ))}
              </select>

              <label>자료 유형</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                <option value="LINK">링크</option>
                <option value="DOCUMENT">문서</option>
                <option value="IDEA">아이디어</option>
              </select>

              <div className="image-upload-section">
                <label>이미지 첨부</label>

                <label className="image-upload-button">
                  <ImagePlus size={18} />
                  이미지 선택
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    hidden
                  />
                </label>

                <p className="image-help">
                  이미지 파일만 가능하며, 최대 2MB까지 업로드할 수 있습니다.
                </p>

                {image && (
                  <div className="image-preview-container">
                    <img
                      src={image}
                      alt="이미지 미리보기"
                      className="image-preview"
                    />
                    <button
                      type="button"
                      className="image-remove-button"
                      onClick={() => {
                        setImage("");
                        setImageFile(null);
                        setRemoveExistingImage(true);
                      }}
                    >
                      <X size={16} />
                      이미지 삭제
                    </button>
                  </div>
                )}
              </div>

              <div className="document-upload-section">
                <label>문서 파일 첨부</label>

                <label className="document-upload-button">
                  <FileUp size={18} />
                  문서 선택
                  <input
                    type="file"
                    accept=".pdf,.ppt,.pptx,.doc,.docx,.hwp,.hwpx"
                    onChange={handleDocumentChange}
                    hidden
                  />
                </label>

                <p className="image-help">
                  PDF, PPT/PPTX, DOC/DOCX, HWP/HWPX · 최대 20MB
                </p>

                {documentName && (
                  <div className="document-file-preview">
                    <FileText size={20} />
                    <div className="document-file-info">
                      <span className="document-file-name">
                        {documentName}
                      </span>
                      <span className="document-file-meta">
                        {documentExtension.toUpperCase()} ·{" "}
                        {formatFileSize(documentSize)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="document-remove-button"
                      onClick={() => {
                        setDocumentFile(null);
                        setDocumentName("");
                        setDocumentExtension("");
                        setDocumentSize(0);
                        setRemoveExistingDocument(true);
                      }}
                    >
                      <X size={15} />
                      삭제
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button
                className="cancel-button"
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
              >
                취소
              </button>
              <button
                className="save-button"
                onClick={() => void handleSave()}
                disabled={isSaving}
              >
                {isSaving
                  ? "저장 중..."
                  : editingId
                    ? "수정 완료"
                    : "자료 저장"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ArchiveApp;
