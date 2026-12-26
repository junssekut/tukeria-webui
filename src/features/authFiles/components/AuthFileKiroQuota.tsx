import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KIRO_CONFIG } from '@/components/quota';
import { Button } from '@/components/ui/Button';
import { IconRefreshCw } from '@/components/ui/icons';
import { QuotaProgressBar } from '@/features/authFiles/components/QuotaProgressBar';
import type { AuthFileItem, KiroQuotaState } from '@/types';
import styles from '@/pages/AuthFilesPage.module.scss';

interface AuthFileKiroQuotaProps {
  file: AuthFileItem;
  disableControls: boolean;
}

export function AuthFileKiroQuota({ file, disableControls }: AuthFileKiroQuotaProps) {
  const { t } = useTranslation();
  const [quota, setQuota] = useState<KiroQuotaState>();
  const loading = quota?.status === 'loading';
  const refreshLabel = t('kiro_quota.refresh_button');

  const refreshQuota = async () => {
    if (loading || disableControls || file.disabled) return;
    setQuota(KIRO_CONFIG.buildLoadingState());
    try {
      const result = await KIRO_CONFIG.fetchQuota(file, t);
      setQuota(KIRO_CONFIG.buildSuccessState(result));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : t('common.unknown_error');
      setQuota(KIRO_CONFIG.buildErrorState(message));
    }
  };

  return (
    <div className={styles.kiroAccountQuota}>
      <div className={styles.kiroAccountQuotaHeader}>
        <strong>{t('kiro_quota.title')}</strong>
        <Button
          variant="secondary"
          size="sm"
          loading={loading}
          disabled={disableControls || file.disabled}
          onClick={() => void refreshQuota()}
          className={styles.kiroQuotaRefreshButton}
        >
          {loading ? null : <IconRefreshCw size={14} aria-hidden="true" />} {refreshLabel}
        </Button>
      </div>
      {quota?.status === 'loading' && (
        <span className={styles.kiroQuotaLoading} role="status">
          {t('kiro_quota.loading')}
        </span>
      )}
      {quota?.status === 'error' && (
        <div className={styles.quotaError} role="alert">
          {t('kiro_quota.load_failed', { message: quota.error })}
        </div>
      )}
      {quota?.status === 'success' && (
        <div className={styles.kiroQuotaResult} aria-live="polite">
          {KIRO_CONFIG.renderQuotaItems(quota, t, { styles, QuotaProgressBar })}
        </div>
      )}
    </div>
  );
}
