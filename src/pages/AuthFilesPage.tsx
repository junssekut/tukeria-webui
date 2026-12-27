import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { animate } from 'motion/mini';
import type { AnimationPlaybackControlsWithThen } from 'motion-dom';
import { useInterval } from '@/hooks/useInterval';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { usePageTransitionLayer } from '@/components/common/PageTransitionLayer';
import { Collapsible } from '@/components/ui/Collapsible';
import { Button } from '@/components/ui/Button';
import {
  IconCheckCircle2,
  IconLayoutGrid,
  IconList,
  IconPlus,
  IconRefreshCw,
  IconTrash2,
} from '@/components/ui/icons';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { copyToClipboard } from '@/utils/clipboard';
import {
  isRuntimeOnlyAuthFile,
  type ResolvedTheme,
} from '@/features/authFiles/constants';
import { AuthFileCard } from '@/features/authFiles/components/AuthFileCard';
import { AuthFileModelsModal } from '@/features/authFiles/components/AuthFileModelsModal';
import { AuthFilesPrefixProxyEditorModal } from '@/features/authFiles/components/AuthFilesPrefixProxyEditorModal';
import { OAuthExcludedCard } from '@/features/authFiles/components/OAuthExcludedCard';
import { OAuthModelAliasCard } from '@/features/authFiles/components/OAuthModelAliasCard';
import { useAuthFilesData } from '@/features/authFiles/hooks/useAuthFilesData';
import { useAuthFilesModels } from '@/features/authFiles/hooks/useAuthFilesModels';
import { useAuthFilesOauth } from '@/features/authFiles/hooks/useAuthFilesOauth';
import { useAuthFilesPrefixProxyEditor } from '@/features/authFiles/hooks/useAuthFilesPrefixProxyEditor';
import { useAuthFilesStatusBarCache } from '@/features/authFiles/hooks/useAuthFilesStatusBarCache';
import {
  AUTH_FILES_PAGE_SIZE_OPTIONS,
  readPersistedAuthFilesCompactMode,
  writeAuthFilesUiState,
  writePersistedAuthFilesCompactMode,
  type AuthFilesPageSizeOption,
} from '@/features/authFiles/uiState';
import { useAuthStore, useNotificationStore, useThemeStore } from '@/stores';
import {
  runCredentialTests,
  type CredentialTestState,
} from '@/features/authFiles/credentialTest';
import {
  AUTH_FILE_BADGE_ORDER,
  getAuthFileBadge,
  needsAttention,
  type AuthFileBadgeKind,
} from '@/features/authFiles/statusBadge';
import type { AuthFileItem } from '@/types';
import { authFilesApi } from '@/services/api';
import styles from './AuthFilesPage.module.scss';

const easePower3Out = (progress: number) => 1 - (1 - progress) ** 4;
const easePower2In = (progress: number) => progress ** 3;
const BATCH_BAR_BASE_TRANSFORM = 'translateX(-50%)';
const BATCH_BAR_HIDDEN_TRANSFORM = 'translateX(-50%) translateY(56px)';


const readInitialUiState = () => {
  const persistedCompactMode = readPersistedAuthFilesCompactMode();
  return {
    // Compact rows are the default; the saved choice wins once the user switches.
    compactMode: typeof persistedCompactMode === 'boolean' ? persistedCompactMode : true,
    // Every visit starts with all credentials on one page. A 5 or 10 picked earlier is
    // not restored, so the list never looks cut short after a reload.
    page: 1,
    pageSizeOption: 'all' as AuthFilesPageSizeOption,
  };
};

const fileNeedsAttention = (file: AuthFileItem) =>
  needsAttention(getAuthFileBadge(file, { runtimeOnly: isRuntimeOnlyAuthFile(file) }));

export function AuthFilesPage() {
  const { t, i18n } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const showConfirmation = useNotificationStore((state) => state.showConfirmation);
  const connectionStatus = useAuthStore((state) => state.connectionStatus);
  const resolvedTheme: ResolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const pageTransitionLayer = usePageTransitionLayer();
  const isCurrentLayer = pageTransitionLayer ? pageTransitionLayer.status === 'current' : true;
  const navigate = useNavigate();

  const [initialUiState] = useState(readInitialUiState);
  const [compactMode, setCompactMode] = useState(initialUiState.compactMode);
  const [page, setPage] = useState(initialUiState.page);
  const [badgeFilter, setBadgeFilter] = useState<AuthFileBadgeKind | 'all'>('all');
  const [testResults, setTestResults] = useState<Record<string, CredentialTestState>>({});
  const [testRun, setTestRun] = useState<{ done: number; total: number } | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);
  const [pageSizeOption, setPageSizeOption] = useState<AuthFilesPageSizeOption>(
    initialUiState.pageSizeOption
  );
  const [viewMode, setViewMode] = useState<'diagram' | 'list'>('list');
  const [batchActionBarVisible, setBatchActionBarVisible] = useState(false);
  const floatingBatchActionsRef = useRef<HTMLDivElement>(null);
  const batchActionAnimationRef = useRef<AnimationPlaybackControlsWithThen | null>(null);
  const previousSelectionCountRef = useRef(0);
  const selectionCountRef = useRef(0);

  const {
    files,
    selectedFiles,
    selectionCount,
    loading,
    error,
    uploading,
    deleting,
    deletingAll,
    statusUpdating,
    batchStatusUpdating,
    fileInputRef,
    loadFiles,
    handleUploadClick,
    handleFileChange,
    handleDelete,
    handleDeleteAll,
    handleDownload,
    handleStatusToggle,
    toggleSelect,
    selectAllVisible,
    invertVisibleSelection,
    deselectAll,
    batchDownload,
    batchSetStatus,
    batchDelete,
  } = useAuthFilesData();

  const statusBarCache = useAuthFilesStatusBarCache(files);

  const {
    excluded,
    excludedError,
    modelAlias,
    modelAliasError,
    allProviderModels,
    loadExcluded,
    loadModelAlias,
    deleteExcluded,
    deleteModelAlias,
    handleMappingUpdate,
    handleDeleteLink,
    handleToggleFork,
    handleRenameAlias,
    handleDeleteAlias,
  } = useAuthFilesOauth({ viewMode, files });

  const {
    modelsModalOpen,
    modelsLoading,
    modelsList,
    modelsFileName,
    modelsFileType,
    modelsError,
    showModels,
    closeModelsModal,
  } = useAuthFilesModels();

  const {
    prefixProxyEditor,
    prefixProxyUpdatedText,
    prefixProxyDirty,
    openPrefixProxyEditor,
    closePrefixProxyEditor,
    handlePrefixProxyChange,
    handlePrefixProxySave,
  } = useAuthFilesPrefixProxyEditor({
    disableControls: connectionStatus !== 'connected',
    loadFiles,
  });

  const disableControls = connectionStatus !== 'connected';


  useEffect(() => {
    writeAuthFilesUiState({ compactMode, page, pageSizeOption });
    writePersistedAuthFilesCompactMode(compactMode);
  }, [compactMode, page, pageSizeOption]);


  const handleHeaderRefresh = useCallback(async () => {
    await Promise.all([loadFiles(), loadExcluded(), loadModelAlias()]);
  }, [loadFiles, loadExcluded, loadModelAlias]);

  useHeaderRefresh(handleHeaderRefresh, isCurrentLayer);

  useEffect(() => {
    if (!isCurrentLayer) return;
    loadFiles();
    loadExcluded();
    loadModelAlias();
  }, [isCurrentLayer, loadFiles, loadExcluded, loadModelAlias]);

  useInterval(
    () => {
      void loadFiles().catch(() => {});
    },
    isCurrentLayer ? 240_000 : null
  );

  const badgeByName = useMemo(
    () =>
      new Map(
        files.map((file) => [
          file.name,
          getAuthFileBadge(file, { runtimeOnly: isRuntimeOnlyAuthFile(file) }),
        ])
      ),
    [files]
  );

  // Active credentials first, then ones needing attention, then disabled; alphabetical within each.
  const allSorted = useMemo(() => {
    const statusRank = (file: (typeof files)[number]) => {
      const badge = badgeByName.get(file.name);
      if (file.disabled === true) return 2;
      return badge && needsAttention(badge) ? 1 : 0;
    };
    return [...files].sort(
      (a, b) => statusRank(a) - statusRank(b) || a.name.localeCompare(b.name)
    );
  }, [badgeByName, files]);

  const badgeCounts = useMemo(() => {
    const counts = new Map<AuthFileBadgeKind, number>();
    badgeByName.forEach((badge) => counts.set(badge.kind, (counts.get(badge.kind) ?? 0) + 1));
    return AUTH_FILE_BADGE_ORDER.filter((kind) => counts.has(kind)).map((kind) => ({
      kind,
      count: counts.get(kind) ?? 0,
      tone: [...badgeByName.values()].find((badge) => badge.kind === kind)?.tone ?? 'muted',
    }));
  }, [badgeByName]);
  // A filter whose credentials are all gone falls back to showing everything.
  const activeBadgeFilter =
    badgeFilter !== 'all' && badgeCounts.some((entry) => entry.kind === badgeFilter)
      ? badgeFilter
      : 'all';
  const sorted = useMemo(
    () =>
      activeBadgeFilter === 'all'
        ? allSorted
        : allSorted.filter((file) => badgeByName.get(file.name)?.kind === activeBadgeFilter),
    [activeBadgeFilter, allSorted, badgeByName]
  );

  // Bulk enable/disable acts on the filtered list and skips credentials already in that state.
  const enableAllTargets = useMemo(
    () =>
      sorted
        .filter((file) => !isRuntimeOnlyAuthFile(file) && file.disabled === true)
        .map((file) => file.name),
    [sorted]
  );
  const disableAllTargets = useMemo(
    () =>
      sorted
        .filter((file) => !isRuntimeOnlyAuthFile(file) && file.disabled !== true)
        .map((file) => file.name),
    [sorted]
  );
  // Check all tests every listed credential, enabled or not.
  const checkAllTargets = useMemo(
    () => sorted.filter((file) => !isRuntimeOnlyAuthFile(file)).map((file) => file.name),
    [sorted]
  );
  const singleTestControllers = useRef(new Set<AbortController>());
  useEffect(() => {
    const singles = singleTestControllers.current;
    return () => {
      testAbortRef.current?.abort();
      singles.forEach((controller) => controller.abort());
    };
  }, []);

  const updateTestResult = useCallback((name: string, state: CredentialTestState | null) => {
    setTestResults((prev) => {
      const next = { ...prev };
      if (state) next[name] = state;
      else delete next[name];
      return next;
    });
  }, []);

  // The row test button: the same full test as Check all, for one credential.
  const handleTestOne = useCallback(
    (name: string) => {
      const controller = new AbortController();
      singleTestControllers.current.add(controller);
      void runCredentialTests([name], (n, signal) => authFilesApi.testCredential(n, signal), {
        signal: controller.signal,
        onUpdate: updateTestResult,
      }).finally(() => singleTestControllers.current.delete(controller));
    },
    [updateTestResult]
  );

  const startCheckAll = async (names: string[]) => {
    const controller = new AbortController();
    testAbortRef.current = controller;
    setTestRun({ done: 0, total: names.length });
    const summary = await runCredentialTests(
      names,
      (name, signal) => authFilesApi.testCredential(name, signal),
      {
        signal: controller.signal,
        onUpdate: (name, state) => {
          updateTestResult(name, state);
          if (state?.state === 'ok' || state?.state === 'limited' || state?.state === 'failed') {
            setTestRun((prev) => prev && { ...prev, done: prev.done + 1 });
          }
        },
      }
    );
    if (testAbortRef.current === controller) testAbortRef.current = null;
    setTestRun(null);
    showNotification(
      t(summary.stopped ? 'auth_files.check_all_stopped' : 'auth_files.check_all_done', {
        ok: summary.ok,
        limited: summary.limited,
        failed: summary.failed,
      }),
      summary.failed > 0 ? 'warning' : 'success',
      6000
    );
  };

  const handleCheckAll = () => {
    if (testRun) {
      testAbortRef.current?.abort();
      return;
    }
    const names = checkAllTargets;
    showConfirmation({
      title: t('auth_files.check_all'),
      message: t('auth_files.check_all_confirm', { count: names.length }),
      variant: 'primary',
      confirmText: t('auth_files.check_all'),
      onConfirm: () => {
        void startCheckAll(names);
      },
    });
  };

  const handleEnableAll = () => {
    void batchSetStatus(enableAllTargets, true);
  };
  const handleDisableAll = () => {
    showConfirmation({
      title: t('auth_files.disable_all'),
      message: t('auth_files.disable_all_confirm', { count: disableAllTargets.length }),
      variant: 'danger',
      confirmText: t('auth_files.disable_all'),
      onConfirm: () => batchSetStatus(disableAllTargets, false),
    });
  };

  const pageSize = pageSizeOption === 'all' ? Math.max(1, sorted.length) : pageSizeOption;
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const pageItems = sorted.slice(start, start + pageSize);
  const selectablePageItems = useMemo(
    () => pageItems.filter((file) => !isRuntimeOnlyAuthFile(file)),
    [pageItems]
  );
  const selectableFilteredItems = useMemo(
    () => sorted.filter((file) => !isRuntimeOnlyAuthFile(file)),
    [sorted]
  );
  const selectedNames = useMemo(() => Array.from(selectedFiles), [selectedFiles]);
  const selectedHasStatusUpdating = useMemo(
    () => selectedNames.some((name) => statusUpdating[name] === true),
    [selectedNames, statusUpdating]
  );
  const batchStatusButtonsDisabled =
    disableControls ||
    selectedNames.length === 0 ||
    batchStatusUpdating ||
    selectedHasStatusUpdating;

  const copyTextWithNotification = useCallback(
    async (text: string) => {
      const copied = await copyToClipboard(text);
      showNotification(
        copied
          ? t('notification.link_copied', { defaultValue: 'Copied to clipboard' })
          : t('notification.copy_failed', { defaultValue: 'Copy failed' }),
        copied ? 'success' : 'error'
      );
    },
    [showNotification, t]
  );

  const openExcludedEditor = useCallback(
    (provider?: string) => {
      const providerValue = (provider || '').trim();
      const params = new URLSearchParams();
      if (providerValue) {
        params.set('provider', providerValue);
      }
      const nextSearch = params.toString();
      navigate(`/auth-files/oauth-excluded${nextSearch ? `?${nextSearch}` : ''}`, {
        state: { fromAuthFiles: true },
      });
    },
    [navigate]
  );

  const openModelAliasEditor = useCallback(
    (provider?: string) => {
      const providerValue = (provider || '').trim();
      const params = new URLSearchParams();
      if (providerValue) {
        params.set('provider', providerValue);
      }
      const nextSearch = params.toString();
      navigate(`/auth-files/oauth-model-alias${nextSearch ? `?${nextSearch}` : ''}`, {
        state: { fromAuthFiles: true },
      });
    },
    [navigate]
  );

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;

    const actionsEl = floatingBatchActionsRef.current;
    if (!actionsEl) {
      document.documentElement.style.removeProperty('--auth-files-action-bar-height');
      return;
    }

    const updatePadding = () => {
      const height = actionsEl.getBoundingClientRect().height;
      document.documentElement.style.setProperty('--auth-files-action-bar-height', `${height}px`);
    };

    updatePadding();
    window.addEventListener('resize', updatePadding);

    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePadding);
    ro?.observe(actionsEl);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updatePadding);
      document.documentElement.style.removeProperty('--auth-files-action-bar-height');
    };
  }, [batchActionBarVisible, selectionCount]);

  useEffect(() => {
    selectionCountRef.current = selectionCount;
  }, [selectionCount]);

  if (selectionCount > 0 && !batchActionBarVisible) {
    setBatchActionBarVisible(true);
  }

  useLayoutEffect(() => {
    if (!batchActionBarVisible) return;
    const currentCount = selectionCount;
    const previousCount = previousSelectionCountRef.current;
    const actionsEl = floatingBatchActionsRef.current;
    if (!actionsEl) return;

    batchActionAnimationRef.current?.stop();
    batchActionAnimationRef.current = null;

    if (currentCount > 0 && previousCount === 0) {
      batchActionAnimationRef.current = animate(
        actionsEl,
        {
          transform: [BATCH_BAR_HIDDEN_TRANSFORM, BATCH_BAR_BASE_TRANSFORM],
          opacity: [0, 1],
        },
        {
          duration: 0.28,
          ease: easePower3Out,
          onComplete: () => {
            actionsEl.style.transform = BATCH_BAR_BASE_TRANSFORM;
            actionsEl.style.opacity = '1';
          },
        }
      );
    } else if (currentCount === 0 && previousCount > 0) {
      batchActionAnimationRef.current = animate(
        actionsEl,
        {
          transform: [BATCH_BAR_BASE_TRANSFORM, BATCH_BAR_HIDDEN_TRANSFORM],
          opacity: [1, 0],
        },
        {
          duration: 0.22,
          ease: easePower2In,
          onComplete: () => {
            if (selectionCountRef.current === 0) {
              setBatchActionBarVisible(false);
            }
          },
        }
      );
    }

    previousSelectionCountRef.current = currentCount;
  }, [batchActionBarVisible, selectionCount]);

  useEffect(
    () => () => {
      batchActionAnimationRef.current?.stop();
      batchActionAnimationRef.current = null;
    },
    []
  );

  const disabledCount = files.filter((file) => file.disabled === true).length;
  const problemCount = files.filter(fileNeedsAttention).length;
  const summary = [
    { label: t('auth_files.summary_total'), value: files.length, tone: 'neutral' },
    {
      label: t('auth_files.status_toggle_label'),
      value: files.length - disabledCount,
      tone: 'success',
    },
    { label: t('auth_files.summary_attention'), value: problemCount, tone: 'danger' },
    { label: t('auth_files.health_status_disabled'), value: disabledCount, tone: 'muted' },
  ];

  const deleteAllButtonLabel = t('auth_files.delete_all_button');

  return (
    <div className={styles.container}>
      <header className={styles.pageHeader}>
        <div className={styles.headerCopy}>
          <h1 className={styles.pageTitle}>{t('auth_files.title_section')}</h1>
          <p className={styles.description}>{t('auth_files.description')}</p>
        </div>
        <div className={styles.headerActions}>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleHeaderRefresh}
            disabled={loading}
            title={t('common.refresh')}
            aria-label={t('common.refresh')}
          >
            <IconRefreshCw size={16} aria-hidden="true" />
            {t('common.refresh')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleUploadClick}
            disabled={disableControls || uploading}
            loading={uploading}
          >
            {t('auth_files.upload_button')}
          </Button>
          <Link to="/oauth" className="btn btn-primary btn-sm">
            <IconPlus size={16} aria-hidden="true" />
            {t('auth_files.connect_kiro')}
          </Link>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            multiple
            hidden
            onChange={handleFileChange}
          />
        </div>
      </header>

      <dl className={styles.overview}>
        {summary.map(({ label, value, tone }) => (
          <div key={tone} className={styles.overviewMetric}>
            <dt>
              <span className={styles.metricDot} data-tone={tone} aria-hidden="true" />
              {label}
            </dt>
            <dd>{loading && files.length === 0 ? '—' : value.toLocaleString(i18n.language)}</dd>
          </div>
        ))}
      </dl>

      <section className={styles.inventory} aria-label={t('auth_files.title_section')}>
        {error && (
          <div className={styles.errorBox} role="alert">
            {error}
          </div>
        )}

        <div className={styles.listHeader}>
          <div className={styles.bulkStatusActions}>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCheckAll}
              disabled={disableControls || (!testRun && checkAllTargets.length === 0)}
            >
              {testRun ? (
                <>
                  <LoadingSpinner size={12} />
                  {t('auth_files.check_all_progress', {
                    done: testRun.done,
                    total: testRun.total,
                  })}
                  <span className={styles.checkAllStop}>{t('auth_files.check_all_stop')}</span>
                </>
              ) : (
                <>
                  <IconCheckCircle2 size={15} aria-hidden="true" />
                  {t('auth_files.check_all')}
                </>
              )}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleEnableAll}
              disabled={disableControls || batchStatusUpdating || enableAllTargets.length === 0}
            >
              {t('auth_files.enable_all')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDisableAll}
              disabled={disableControls || batchStatusUpdating || disableAllTargets.length === 0}
            >
              {t('auth_files.disable_all')}
            </Button>
          </div>
          <div className={styles.viewSwitch} role="group" aria-label={t('auth_files.view_switch')}>
            {[
              { compact: false, label: t('auth_files.view_cards'), Icon: IconLayoutGrid },
              { compact: true, label: t('auth_files.view_compact'), Icon: IconList },
            ].map(({ compact, label, Icon }) => (
              <button
                key={label}
                type="button"
                className={styles.viewSwitchButton}
                aria-pressed={compactMode === compact}
                aria-label={label}
                title={label}
                onClick={() => {
                  if (compactMode === compact) return;
                  setCompactMode(compact);
                  setPage(1);
                }}
              >
                <Icon size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        {badgeCounts.length > 1 && (
          <div
            className={styles.badgeFilters}
            role="group"
            aria-label={t('auth_files.badge_filter_label')}
          >
            {[
              { kind: 'all' as const, count: files.length, tone: 'neutral' },
              ...badgeCounts,
            ].map(({ kind, count, tone }) => (
              <button
                key={kind}
                type="button"
                className={styles.badgeFilter}
                aria-pressed={activeBadgeFilter === kind}
                onClick={() => {
                  setBadgeFilter(kind);
                  setPage(1);
                }}
              >
                {kind !== 'all' && (
                  <span className={styles.badgeFilterDot} data-tone={tone} aria-hidden="true" />
                )}
                {kind === 'all' ? t('auth_files.filter_all') : t(`auth_files.badge_${kind}`)}
                <span className={styles.badgeFilterCount}>{count}</span>
              </button>
            ))}
          </div>
        )}

        {loading && files.length === 0 ? (
          <div className={styles.hint} role="status">
            {t('common.loading')}
          </div>
        ) : pageItems.length === 0 ? (
          <EmptyState
            title={t(
              files.length === 0 ? 'auth_files.empty_title' : 'auth_files.search_empty_title'
            )}
            description={t(
              files.length === 0 ? 'auth_files.empty_desc' : 'auth_files.search_empty_desc'
            )}
          />
        ) : (
          <ul className={compactMode ? styles.fileList : styles.cardGrid} role="list">
            {pageItems.map((file) => (
              <li key={file.name}>
                <AuthFileCard
                  file={file}
                  compact={compactMode}
                  selected={selectedFiles.has(file.name)}
                  resolvedTheme={resolvedTheme}
                  disableControls={disableControls}
                  deleting={deleting}
                  statusUpdating={statusUpdating}
                  quotaFilterType={null}
                  statusBarCache={statusBarCache}
                  onShowModels={showModels}
                  onDownload={handleDownload}
                  onOpenPrefixProxyEditor={openPrefixProxyEditor}
                  onDelete={handleDelete}
                  onToggleStatus={handleStatusToggle}
                  onToggleSelect={toggleSelect}
                  testResult={testResults[file.name]}
                  onTest={handleTestOne}
                />
              </li>
            ))}
          </ul>
        )}

        {sorted.length > 0 && (
          <div className={styles.pagination}>
            <div
              className={styles.viewSwitch}
              role="group"
              aria-label={t('auth_files.page_size_label')}
            >
              {AUTH_FILES_PAGE_SIZE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`${styles.viewSwitchButton} ${styles.pageSizeButton}`}
                  aria-pressed={pageSizeOption === option}
                  onClick={() => {
                    if (pageSizeOption === option) return;
                    setPageSizeOption(option);
                    setPage(1);
                  }}
                >
                  {option === 'all' ? t('auth_files.page_size_all') : option}
                </button>
              ))}
            </div>
            {totalPages > 1 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage <= 1}
              >
                {t('auth_files.pagination_prev')}
              </Button>
            )}
            <div className={styles.pageInfo}>
              {t('auth_files.pagination_info', {
                current: currentPage,
                total: totalPages,
                count: sorted.length,
              })}
            </div>
            {totalPages > 1 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage >= totalPages}
              >
                {t('auth_files.pagination_next')}
              </Button>
            )}
          </div>
        )}

        {files.length > 0 && (
          <div className={styles.inventoryFooter}>
            <span className={styles.resultCount} role="status">
              {t('auth_files.results_count', {
                shown: sorted.length.toLocaleString(i18n.language),
                total: files.length.toLocaleString(i18n.language),
              })}
            </span>
            <Button
              className={styles.deleteAll}
              variant="ghost"
              size="sm"
              onClick={() =>
                handleDeleteAll({
                  filter: 'all',
                  problemOnly: false,
                  disabledOnly: false,
                  onResetFilterToAll: () => undefined,
                  onResetProblemOnly: () => undefined,
                  onResetDisabledOnly: () => undefined,
                })
              }
              disabled={disableControls || loading || deletingAll}
              loading={deletingAll}
            >
              <IconTrash2 size={15} aria-hidden="true" />
              {deleteAllButtonLabel}
            </Button>
          </div>
        )}
      </section>

      <Collapsible label={t('auth_files.model_rules')} className={styles.modelRules}>
        <div className={styles.ruleSections}>
          <OAuthExcludedCard
            disableControls={disableControls}
            excludedError={excludedError}
            excluded={excluded}
            onAdd={() => openExcludedEditor()}
            onEdit={openExcludedEditor}
            onDelete={deleteExcluded}
          />

          <OAuthModelAliasCard
            disableControls={disableControls}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onAdd={() => openModelAliasEditor()}
            onEditProvider={openModelAliasEditor}
            onDeleteProvider={deleteModelAlias}
            modelAliasError={modelAliasError}
            modelAlias={modelAlias}
            allProviderModels={allProviderModels}
            onUpdate={handleMappingUpdate}
            onDeleteLink={handleDeleteLink}
            onToggleFork={handleToggleFork}
            onRenameAlias={handleRenameAlias}
            onDeleteAlias={handleDeleteAlias}
          />
        </div>
      </Collapsible>

      <AuthFileModelsModal
        open={modelsModalOpen}
        fileName={modelsFileName}
        fileType={modelsFileType}
        loading={modelsLoading}
        error={modelsError}
        models={modelsList}
        excluded={excluded}
        onClose={closeModelsModal}
        onCopyText={copyTextWithNotification}
      />

      <AuthFilesPrefixProxyEditorModal
        disableControls={disableControls}
        editor={prefixProxyEditor}
        updatedText={prefixProxyUpdatedText}
        dirty={prefixProxyDirty}
        onClose={closePrefixProxyEditor}
        onCopyText={copyTextWithNotification}
        onSave={handlePrefixProxySave}
        onChange={handlePrefixProxyChange}
      />

      {batchActionBarVisible && typeof document !== 'undefined'
        ? createPortal(
            <div className={styles.batchActionContainer} ref={floatingBatchActionsRef}>
              <div className={styles.batchActionBar}>
                <div className={styles.batchActionLeft}>
                  <span className={styles.batchSelectionText}>
                    {t('auth_files.batch_selected', { count: selectionCount })}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => selectAllVisible(pageItems)}
                    disabled={selectablePageItems.length === 0}
                  >
                    {t('auth_files.batch_select_page')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => selectAllVisible(sorted)}
                    disabled={selectableFilteredItems.length === 0}
                  >
                    {t('auth_files.batch_select_filtered')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => invertVisibleSelection(pageItems)}
                    disabled={selectablePageItems.length === 0}
                  >
                    {t('auth_files.batch_invert_page')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={deselectAll}>
                    {t('auth_files.batch_deselect')}
                  </Button>
                </div>
                <div className={styles.batchActionRight}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void batchDownload(selectedNames)}
                    disabled={disableControls || selectedNames.length === 0}
                  >
                    {t('auth_files.batch_download')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => batchSetStatus(selectedNames, true)}
                    disabled={batchStatusButtonsDisabled}
                  >
                    {t('auth_files.batch_enable')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => batchSetStatus(selectedNames, false)}
                    disabled={batchStatusButtonsDisabled}
                  >
                    {t('auth_files.batch_disable')}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => batchDelete(selectedNames)}
                    disabled={disableControls || selectedNames.length === 0}
                  >
                    {t('common.delete')}
                  </Button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
