import { useTranslation } from 'react-i18next';
import type { ReactElement, ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { AuthFileItem } from '@/types';
import { Button } from '@/components/ui/Button';
import { IconRefreshCw } from '@/components/ui/icons';
import kiroIcon from '@/assets/icons/kiro.svg';
import styles from '@/pages/QuotaPage.module.scss';

type QuotaStatus = 'idle' | 'loading' | 'success' | 'error';

export interface QuotaStatusState {
  status: QuotaStatus;
  error?: string;
  errorStatus?: number;
}

export interface QuotaProgressBarProps {
  percent: number | null;
  highThreshold: number;
  mediumThreshold: number;
}

export function QuotaProgressBar({
  percent,
  highThreshold,
  mediumThreshold,
}: QuotaProgressBarProps) {
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const normalized = percent === null ? null : clamp(percent, 0, 100);
  const fillClass =
    normalized === null
      ? styles.quotaBarFillMedium
      : normalized >= highThreshold
        ? styles.quotaBarFillHigh
        : normalized >= mediumThreshold
          ? styles.quotaBarFillMedium
          : styles.quotaBarFillLow;
  const widthPercent = Math.round(normalized ?? 0);

  return (
    <div className={styles.quotaBar}>
      <div
        className={`${styles.quotaBarFill} ${fillClass}`}
        style={{ width: `${widthPercent}%` }}
      />
    </div>
  );
}

export interface QuotaRenderHelpers {
  styles: typeof styles;
  QuotaProgressBar: (props: QuotaProgressBarProps) => ReactElement;
}

interface QuotaAccountRowProps<TState extends QuotaStatusState> {
  item: AuthFileItem;
  quota?: TState;
  i18nPrefix: string;
  canRefresh: boolean;
  onRefresh: () => void;
  renderQuotaItems: (quota: TState, t: TFunction, helpers: QuotaRenderHelpers) => ReactNode;
}

export function QuotaAccountRow<TState extends QuotaStatusState>({
  item,
  quota,
  i18nPrefix,
  canRefresh,
  onRefresh,
  renderQuotaItems,
}: QuotaAccountRowProps<TState>) {
  const { t } = useTranslation();
  const loading = quota?.status === 'loading';
  const errorMessage = resolveQuotaErrorMessage(
    t,
    quota?.errorStatus,
    quota?.error || t('common.unknown_error')
  );

  return (
    <li className={styles.accountRow}>
      <div className={styles.accountIdentity}>
        <img src={kiroIcon} alt="" />
        <span className={styles.fileName}>{item.name}</span>
      </div>
      <div className={styles.accountUsage} aria-live="polite" aria-busy={loading}>
        {loading ? (
          <span className={styles.quotaMessage}>{t(`${i18nPrefix}.loading`)}</span>
        ) : quota?.status === 'error' ? (
          <span className={styles.quotaError}>
            {t(`${i18nPrefix}.load_failed`, { message: errorMessage })}
          </span>
        ) : quota?.status === 'success' ? (
          renderQuotaItems(quota, t, { styles, QuotaProgressBar })
        ) : (
          <span className={styles.quotaMessage}>{t('quota_management.not_checked')}</span>
        )}
      </div>
      <Button
        className={styles.rowAction}
        variant="ghost"
        size="sm"
        disabled={!canRefresh || loading}
        loading={loading}
        onClick={onRefresh}
        aria-label={t('quota_management.refresh_account', { name: item.name })}
      >
        {!loading && <IconRefreshCw size={15} aria-hidden="true" />}
        {t('common.refresh')}
      </Button>
    </li>
  );
}

const resolveQuotaErrorMessage = (
  t: TFunction,
  status: number | undefined,
  fallback: string
): string => {
  if (status === 404) return t('common.quota_update_required');
  if (status === 403) return t('common.quota_check_credential');
  return fallback;
};
