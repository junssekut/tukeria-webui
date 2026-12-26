import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { usePageTransitionLayer } from '@/components/common/PageTransitionLayer';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useAuthStore } from '@/stores';
import { authFilesApi } from '@/services/api';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { IconTimer } from '@/components/ui/icons';
import { QuotaSection, KIRO_CONFIG } from '@/components/quota';
import type { AuthFileItem } from '@/types';
import styles from './QuotaPage.module.scss';

export function QuotaPage() {
  const { t } = useTranslation();
  const layer = usePageTransitionLayer();
  const current = !layer || layer.status === 'current';
  const connectionStatus = useAuthStore((state) => state.connectionStatus);

  const [files, setFiles] = useState<AuthFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useLocalStorage('quotaPage.autoRefreshEnabled', true);

  const disableControls = connectionStatus !== 'connected';

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await authFilesApi.list();
      setFiles(data?.files || []);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : t('notification.refresh_failed');
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useHeaderRefresh(loadFiles, current);

  useEffect(() => {
    if (current) void loadFiles();
  }, [current, loadFiles]);

  return (
    <div className={styles.container}>
      <header className={styles.pageHeader}>
        <div className={styles.headerCopy}>
          <h1 className={styles.pageTitle}>{t('quota_management.title')}</h1>
          <p className={styles.description}>{t('quota_management.description')}</p>
        </div>
        <ToggleSwitch
          checked={autoRefresh}
          onChange={setAutoRefresh}
          disabled={disableControls}
          label={
            <span className={styles.autoRefreshLabel}>
              <IconTimer size={16} />
              {t('quota_management.auto_refresh')}
            </span>
          }
          ariaLabel={t('quota_management.auto_refresh_hint')}
        />
      </header>

      {error && (
        <div className={styles.errorBox} role="alert">
          {error}
        </div>
      )}

      <QuotaSection
        config={KIRO_CONFIG}
        files={files}
        loading={loading}
        disabled={disableControls}
        autoRefresh={autoRefresh && current}
      />
    </div>
  );
}
