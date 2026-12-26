/**
 * Generic quota section component.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { triggerHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { useInterval } from '@/hooks/useInterval';
import { useNotificationStore, useQuotaStore } from '@/stores';
import type { AuthFileItem } from '@/types';
import { getStatusFromError } from '@/utils/quota';
import { QuotaAccountRow } from './QuotaAccountRow';
import type { QuotaStatusState } from './QuotaAccountRow';
import { useQuotaLoader } from './useQuotaLoader';
import type { QuotaConfig } from './quotaConfigs';
import { IconRefreshCw } from '@/components/ui/icons';
import styles from '@/pages/QuotaPage.module.scss';

type QuotaUpdater<T> = T | ((prev: T) => T);

type QuotaSetter<T> = (updater: QuotaUpdater<T>) => void;

type ViewMode = 'paged' | 'all';

const ITEMS_PER_PAGE = 12;
const MAX_SHOW_ALL_THRESHOLD = 30;
// Polling cadence for live quota monitoring (matches the credential-friendly 60s rhythm).
const QUOTA_AUTO_REFRESH_INTERVAL_MS = 60000;

interface QuotaPaginationState<T> {
  pageSize: number;
  totalPages: number;
  currentPage: number;
  pageItems: T[];
  setPageSize: (size: number) => void;
  goToPrev: () => void;
  goToNext: () => void;
  loading: boolean;
  loadingScope: 'page' | 'all' | null;
  setLoading: (loading: boolean, scope?: 'page' | 'all' | null) => void;
}

const useQuotaPagination = <T,>(items: T[], defaultPageSize = 6): QuotaPaginationState<T> => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(defaultPageSize);
  const [loading, setLoadingState] = useState(false);
  const [loadingScope, setLoadingScope] = useState<'page' | 'all' | null>(null);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(items.length / pageSize)),
    [items.length, pageSize]
  );

  const currentPage = useMemo(() => Math.min(page, totalPages), [page, totalPages]);

  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, currentPage, pageSize]);

  const setPageSize = useCallback((size: number) => {
    setPageSizeState(size);
    setPage(1);
  }, []);

  const goToPrev = useCallback(() => {
    setPage((prev) => Math.max(1, prev - 1));
  }, []);

  const goToNext = useCallback(() => {
    setPage((prev) => Math.min(totalPages, prev + 1));
  }, [totalPages]);

  const setLoading = useCallback((isLoading: boolean, scope?: 'page' | 'all' | null) => {
    setLoadingState(isLoading);
    setLoadingScope(isLoading ? (scope ?? null) : null);
  }, []);

  return {
    pageSize,
    totalPages,
    currentPage,
    pageItems,
    setPageSize,
    goToPrev,
    goToNext,
    loading,
    loadingScope,
    setLoading,
  };
};

interface QuotaSectionProps<TState extends QuotaStatusState, TData> {
  config: QuotaConfig<TState, TData>;
  files: AuthFileItem[];
  loading: boolean;
  disabled: boolean;
  autoRefresh: boolean;
}

export function QuotaSection<TState extends QuotaStatusState, TData>({
  config,
  files,
  loading,
  disabled,
  autoRefresh,
}: QuotaSectionProps<TState, TData>) {
  const { t, i18n } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const setQuota = useQuotaStore((state) => state[config.storeSetter]) as QuotaSetter<
    Record<string, TState>
  >;

  const [viewMode, setViewMode] = useState<ViewMode>('paged');
  const [showTooManyWarning, setShowTooManyWarning] = useState(false);

  const filteredFiles = useMemo(
    () => files.filter((file) => config.filterFn(file)),
    [files, config]
  );
  const showAllAllowed = filteredFiles.length <= MAX_SHOW_ALL_THRESHOLD;
  const effectiveViewMode: ViewMode = viewMode === 'all' && !showAllAllowed ? 'paged' : viewMode;

  const {
    pageSize,
    totalPages,
    currentPage,
    pageItems,
    setPageSize,
    goToPrev,
    goToNext,
    loading: sectionLoading,
    setLoading,
  } = useQuotaPagination(filteredFiles, ITEMS_PER_PAGE);

  useEffect(() => {
    if (showAllAllowed) return;
    if (viewMode !== 'all') return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setViewMode('paged');
      setShowTooManyWarning(true);
    });

    return () => {
      cancelled = true;
    };
  }, [showAllAllowed, viewMode]);

  // Update page size based on view mode and columns
  useEffect(() => {
    if (effectiveViewMode === 'all') {
      setPageSize(Math.max(1, filteredFiles.length));
    } else {
      setPageSize(ITEMS_PER_PAGE);
    }
  }, [effectiveViewMode, filteredFiles.length, setPageSize]);

  const { quota, loadQuota } = useQuotaLoader(config);

  const pendingQuotaRefreshRef = useRef(false);
  const prevFilesLoadingRef = useRef(loading);

  const handleRefresh = useCallback(() => {
    pendingQuotaRefreshRef.current = true;
    void triggerHeaderRefresh();
  }, []);

  useEffect(() => {
    const wasLoading = prevFilesLoadingRef.current;
    prevFilesLoadingRef.current = loading;

    if (!pendingQuotaRefreshRef.current) return;
    if (loading) return;
    if (!wasLoading) return;

    pendingQuotaRefreshRef.current = false;
    const scope = effectiveViewMode === 'all' ? 'all' : 'page';
    const targets = effectiveViewMode === 'all' ? filteredFiles : pageItems;
    if (targets.length === 0) return;
    loadQuota(targets, scope, setLoading);
  }, [loading, effectiveViewMode, filteredFiles, pageItems, loadQuota, setLoading]);

  useEffect(() => {
    if (loading) return;
    if (filteredFiles.length === 0) {
      setQuota({});
      return;
    }
    setQuota((prev) => {
      const nextState: Record<string, TState> = {};
      filteredFiles.forEach((file) => {
        const cached = prev[file.name];
        if (cached) {
          nextState[file.name] = cached;
        }
      });
      return nextState;
    });
  }, [filteredFiles, loading, setQuota]);

  const refreshQuotaForFile = useCallback(
    async (file: AuthFileItem) => {
      if (disabled || file.disabled) return;
      if (quota[file.name]?.status === 'loading') return;

      setQuota((prev) => ({
        ...prev,
        [file.name]: config.buildLoadingState(),
      }));

      try {
        const data = await config.fetchQuota(file, t);
        setQuota((prev) => ({
          ...prev,
          [file.name]: config.buildSuccessState(data),
        }));
        showNotification(t('auth_files.quota_refresh_success', { name: file.name }), 'success');
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : t('common.unknown_error');
        const status = getStatusFromError(err);
        setQuota((prev) => ({
          ...prev,
          [file.name]: config.buildErrorState(message, status),
        }));
        showNotification(
          t('auth_files.quota_refresh_failed', { name: file.name, message }),
          'error'
        );
      }
    },
    [config, disabled, quota, setQuota, showNotification, t]
  );

  // Live monitoring: while auto-refresh is on, poll quota for the visible cards on a fixed cadence.
  // loadQuota carries its own in-flight guard, so overlapping ticks (or a manual refresh) are coalesced.
  // silent=true keeps the rendered numbers visible between ticks and preserves last-known-good on
  // transient errors, so the panel updates calmly instead of flashing "loading"/error every minute.
  useInterval(
    () => {
      if (!autoRefresh || disabled) return;
      const scope = effectiveViewMode === 'all' ? 'all' : 'page';
      const targets = effectiveViewMode === 'all' ? filteredFiles : pageItems;
      if (targets.length === 0) return;
      loadQuota(targets, scope, setLoading, true);
    },
    autoRefresh && !disabled ? QUOTA_AUTO_REFRESH_INTERVAL_MS : null
  );

  // With auto-refresh on, fetch quota as soon as the account list is ready instead of
  // waiting for the first 60s tick.
  const autoLoadedRef = useRef(false);
  useEffect(() => {
    if (!autoRefresh) {
      autoLoadedRef.current = false;
      return;
    }
    if (autoLoadedRef.current || loading || disabled) return;
    const targets = effectiveViewMode === 'all' ? filteredFiles : pageItems;
    if (targets.length === 0) return;
    autoLoadedRef.current = true;
    loadQuota(targets, effectiveViewMode === 'all' ? 'all' : 'page', setLoading);
  }, [
    autoRefresh,
    loading,
    disabled,
    effectiveViewMode,
    filteredFiles,
    pageItems,
    loadQuota,
    setLoading,
  ]);

  const totals = useMemo(() => {
    if (!config.getTotals) return null;
    let used = 0;
    let limit = 0;
    let accounts = 0;
    filteredFiles.forEach((file) => {
      const state = quota[file.name];
      const result = state ? config.getTotals?.(state) : null;
      if (!result) return;
      used += result.used;
      limit += result.limit;
      accounts += 1;
    });
    if (accounts === 0 || limit <= 0) return null;
    const remaining = Math.max(0, limit - used);
    return {
      used,
      limit,
      remaining,
      accounts,
      remainingPercent: Math.max(0, Math.min(100, (remaining / limit) * 100)),
    };
  }, [config, filteredFiles, quota]);

  const formatAmount = (value: number) =>
    value.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
  const totalTone = !totals
    ? 'neutral'
    : totals.remainingPercent >= 70
      ? 'high'
      : totals.remainingPercent >= 30
        ? 'medium'
        : 'low';

  const summary = [
    { label: t('quota_management.accounts'), count: filteredFiles.length, tone: 'neutral' },
    {
      label: t('quota_management.loaded'),
      count: filteredFiles.filter((file) => quota[file.name]?.status === 'success').length,
      tone: 'success',
    },
    {
      label: t('quota_management.refresh_errors'),
      count: filteredFiles.filter((file) => quota[file.name]?.status === 'error').length,
      tone: 'warning',
    },
  ];
  const isRefreshing = sectionLoading || loading;
  const refreshLabel =
    effectiveViewMode === 'paged' && filteredFiles.length > pageSize
      ? t('quota_management.refresh_visible')
      : t('quota_management.refresh_all_credentials');

  return (
    <section className={styles.accounts} aria-labelledby="quota-list-heading">
      <div className={styles.totalPanel} data-tone={totalTone}>
        <div className={styles.totalHeader}>
          <span className={styles.totalLabel}>{t('quota_management.total_label')}</span>
          {totals && (
            <span className={styles.totalAccounts}>
              {t('quota_management.total_accounts', {
                count: totals.accounts,
                total: filteredFiles.length,
              })}
            </span>
          )}
        </div>
        {totals ? (
          <>
            <div className={styles.totalFigures}>
              <span className={styles.totalPercent}>
                {Math.round(totals.remainingPercent)}
                <small>%</small>
              </span>
              <span className={styles.totalCaption}>{t('quota_management.total_remaining')}</span>
              <span className={styles.totalAmounts}>
                {t('quota_management.total_amounts', {
                  used: formatAmount(totals.used),
                  limit: formatAmount(totals.limit),
                  remaining: formatAmount(totals.remaining),
                })}
              </span>
            </div>
            <div
              className={styles.totalBar}
              role="progressbar"
              aria-label={t('quota_management.total_remaining')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(totals.remainingPercent)}
            >
              <div
                className={styles.totalBarFill}
                style={{ width: `${totals.remainingPercent}%` }}
              />
            </div>
          </>
        ) : (
          <p className={styles.totalEmpty}>
            {isRefreshing ? t(`${config.i18nPrefix}.loading`) : t('quota_management.total_empty')}
          </p>
        )}
      </div>
      <dl className={styles.overview}>
        {summary.map(({ label, count, tone }) => (
          <div key={tone} className={styles.overviewMetric}>
            <dt>
              <span className={styles.metricDot} data-tone={tone} aria-hidden="true" />
              {label}
            </dt>
            <dd>{loading && files.length === 0 ? '—' : count.toLocaleString(i18n.language)}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.listToolbar}>
        <h2 id="quota-list-heading">{t('kiro_quota.title')}</h2>
        <div className={styles.headerActions}>
          {filteredFiles.length > ITEMS_PER_PAGE && (
            <div className={styles.viewModeToggle}>
              <Button
                variant="secondary"
                size="sm"
                className={`${styles.viewModeButton} ${
                  effectiveViewMode === 'paged' ? styles.viewModeButtonActive : ''
                }`}
                aria-pressed={effectiveViewMode === 'paged'}
                onClick={() => setViewMode('paged')}
              >
                {t('auth_files.view_mode_paged')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className={`${styles.viewModeButton} ${
                  effectiveViewMode === 'all' ? styles.viewModeButtonActive : ''
                }`}
                aria-pressed={effectiveViewMode === 'all'}
                onClick={() => {
                  if (filteredFiles.length > MAX_SHOW_ALL_THRESHOLD) {
                    setShowTooManyWarning(true);
                  } else {
                    setViewMode('all');
                  }
                }}
              >
                {t('auth_files.view_mode_all')}
              </Button>
            </div>
          )}
          <Button
            variant="primary"
            size="sm"
            className={styles.refreshAllButton}
            onClick={handleRefresh}
            disabled={disabled || isRefreshing || filteredFiles.length === 0}
            loading={isRefreshing}
            aria-label={refreshLabel}
          >
            {!isRefreshing && <IconRefreshCw size={16} />}
            {refreshLabel}
          </Button>
        </div>
      </div>
      {loading && filteredFiles.length === 0 ? (
        <p className={styles.quotaMessage} role="status">
          {t('common.loading')}
        </p>
      ) : filteredFiles.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState
            title={t(`${config.i18nPrefix}.empty_title`)}
            description={t(`${config.i18nPrefix}.empty_desc`)}
          />
          <Link className="btn btn-secondary btn-sm" to="/oauth">
            {t('auth_files.connect_kiro')}
          </Link>
        </div>
      ) : (
        <>
          <div className={styles.columnHeadings} aria-hidden="true">
            <span>{t('quota_management.account')}</span>
            <span>{t('quota_management.usage')}</span>
          </div>
          <ul className={styles.accountList}>
            {pageItems.map((item) => (
              <QuotaAccountRow
                key={item.name}
                item={item}
                quota={quota[item.name]}
                i18nPrefix={config.i18nPrefix}
                canRefresh={!disabled && !item.disabled}
                onRefresh={() => void refreshQuotaForFile(item)}
                renderQuotaItems={config.renderQuotaItems}
              />
            ))}
          </ul>
          {filteredFiles.length > pageSize && effectiveViewMode === 'paged' && (
            <div className={styles.pagination}>
              <Button variant="secondary" size="sm" onClick={goToPrev} disabled={currentPage <= 1}>
                {t('auth_files.pagination_prev')}
              </Button>
              <div className={styles.pageInfo}>
                {t('auth_files.pagination_info', {
                  current: currentPage,
                  total: totalPages,
                  count: filteredFiles.length,
                })}
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={goToNext}
                disabled={currentPage >= totalPages}
              >
                {t('auth_files.pagination_next')}
              </Button>
            </div>
          )}
        </>
      )}
      {showTooManyWarning && (
        <div className={styles.warningOverlay} onClick={() => setShowTooManyWarning(false)}>
          <div className={styles.warningModal} onClick={(e) => e.stopPropagation()}>
            <p>{t('auth_files.too_many_files_warning')}</p>
            <Button variant="primary" size="sm" onClick={() => setShowTooManyWarning(false)}>
              {t('common.confirm')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
