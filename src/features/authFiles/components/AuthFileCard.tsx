import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { SelectionCheckbox } from '@/components/ui/SelectionCheckbox';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  IconDownload,
  IconAlertTriangle,
  IconModelCluster,
  IconSettings,
  IconTrash2,
} from '@/components/ui/icons';
import { ProviderStatusBar } from '@/components/providers/ProviderStatusBar';
import type { AuthFileItem } from '@/types';
import { isKiroFile, resolveAuthProvider } from '@/utils/quota';
import {
  normalizeRecentRequestAuthIndex,
  normalizeRecentRequestBuckets,
  normalizeUsageTotal,
  statusBarDataFromRecentRequests,
} from '@/utils/recentRequests';
import {
  QUOTA_PROVIDER_TYPES,
  getAuthFileIcon,
  getAuthFileStatusMessage,
  hasAuthFileProblem,
  getTypeColor,
  getTypeLabel,
  isRuntimeOnlyAuthFile,
  normalizeProviderKey,
  parsePriorityValue,
  type QuotaProviderType,
  type ResolvedTheme,
} from '@/features/authFiles/constants';
import type { AuthFileStatusBarData } from '@/features/authFiles/hooks/useAuthFilesStatusBarCache';
import { AuthFileQuotaSection } from '@/features/authFiles/components/AuthFileQuotaSection';
import { AuthFileKiroQuota } from '@/features/authFiles/components/AuthFileKiroQuota';
import styles from '@/pages/AuthFilesPage.module.scss';

export type AuthFileCardProps = {
  file: AuthFileItem;
  compact: boolean;
  selected: boolean;
  resolvedTheme: ResolvedTheme;
  disableControls: boolean;
  deleting: string | null;
  statusUpdating: Record<string, boolean>;
  quotaFilterType: QuotaProviderType | null;
  statusBarCache: Map<string, AuthFileStatusBarData>;
  onShowModels: (file: AuthFileItem) => void;
  onDownload: (name: string) => void;
  onOpenPrefixProxyEditor: (file: AuthFileItem) => void;
  onDelete: (name: string) => void;
  onToggleStatus: (file: AuthFileItem, enabled: boolean) => void;
  onToggleSelect: (name: string) => void;
};

const resolveQuotaType = (file: AuthFileItem): QuotaProviderType | null => {
  const provider = resolveAuthProvider(file);
  if (!QUOTA_PROVIDER_TYPES.has(provider as QuotaProviderType)) return null;
  return provider as QuotaProviderType;
};

export function AuthFileCard(props: AuthFileCardProps) {
  const { t, i18n } = useTranslation();
  const {
    file,
    compact,
    selected,
    resolvedTheme,
    disableControls,
    deleting,
    statusUpdating,
    quotaFilterType,
    statusBarCache,
    onShowModels,
    onDownload,
    onOpenPrefixProxyEditor,
    onDelete,
    onToggleStatus,
    onToggleSelect,
  } = props;

  const recentBuckets = normalizeRecentRequestBuckets(file.recent_requests ?? file.recentRequests);
  const fileStats = {
    success: normalizeUsageTotal(file.success),
    failure: normalizeUsageTotal(file.failed),
  };
  const isRuntimeOnly = isRuntimeOnlyAuthFile(file);
  const providerKey = normalizeProviderKey(String(file.type ?? file.provider ?? 'unknown'));
  const isAistudio = providerKey === 'aistudio';
  const showModelsButton = !isRuntimeOnly || isAistudio;
  const typeColor = getTypeColor(providerKey, resolvedTheme);
  const typeLabel = getTypeLabel(t, providerKey);
  const providerIcon = getAuthFileIcon(providerKey, resolvedTheme);

  const quotaType =
    quotaFilterType && resolveQuotaType(file) === quotaFilterType ? quotaFilterType : null;

  const showQuotaLayout = Boolean(quotaType) && !isRuntimeOnly;

  const showKiroQuota = isKiroFile(file) && !isRuntimeOnly;

  const rawAuthIndex = file['auth_index'] ?? file.authIndex;
  const authIndexKey = normalizeRecentRequestAuthIndex(rawAuthIndex);
  const statusData =
    (authIndexKey && statusBarCache.get(authIndexKey)) ||
    statusBarDataFromRecentRequests(recentBuckets);
  const rawStatusMessage = getAuthFileStatusMessage(file);
  const email = typeof file.email === 'string' ? file.email.trim() : '';
  const hasStatusWarning = hasAuthFileProblem(file);

  const priorityValue = parsePriorityValue(file.priority ?? file['priority']);
  const noteValue = typeof file.note === 'string' ? file.note.trim() : '';
  const stateLabel = isRuntimeOnly
    ? t('auth_files.type_virtual') || '虚拟认证文件'
    : file.disabled
      ? t('auth_files.health_status_disabled')
      : hasStatusWarning
        ? t('auth_files.health_status_error')
        : rawStatusMessage
          ? t('auth_files.health_status_healthy')
          : t('auth_files.status_toggle_label');
  const stateBadgeClass = isRuntimeOnly
    ? styles.stateBadgeVirtual
    : file.disabled
      ? styles.stateBadgeDisabled
      : hasStatusWarning
        ? styles.stateBadgeError
        : styles.stateBadgeActive;

  const isFailing = hasStatusWarning && !file.disabled && !isRuntimeOnly;
  const problemClass = isFailing ? styles.fileRowProblem : '';

  if (compact) {
    return (
      <article
        className={`${styles.compactRow} ${problemClass} ${selected ? styles.fileRowSelected : ''}`}
        aria-label={file.name}
      >
        {!isRuntimeOnly ? (
          <SelectionCheckbox
            checked={selected}
            onChange={() => onToggleSelect(file.name)}
            ariaLabel={file.name}
          />
        ) : (
          <span />
        )}
        <div className={styles.compactIdentity}>
          {providerIcon ? (
            <img src={providerIcon} alt="" className={styles.compactIcon} />
          ) : (
            <span className={styles.compactIcon}>{typeLabel.slice(0, 1).toUpperCase()}</span>
          )}
          <span className={styles.compactName} title={file.name}>
            {file.name}
          </span>
          {isFailing && rawStatusMessage ? (
            <span className={styles.compactError} title={rawStatusMessage}>
              <IconAlertTriangle size={13} aria-hidden="true" />
              {rawStatusMessage}
            </span>
          ) : (
            email &&
            email !== file.name && (
              <span className={styles.compactEmail} title={email}>
                {email}
              </span>
            )
          )}
        </div>
        <span className={`${styles.stateBadge} ${stateBadgeClass}`}>{stateLabel}</span>
        <span className={styles.compactStats}>
          <span className={styles.statSuccess}>
            {fileStats.success.toLocaleString(i18n.language)}
          </span>
          <span aria-hidden="true">/</span>
          <span className={styles.statFailure}>
            {fileStats.failure.toLocaleString(i18n.language)}
          </span>
        </span>
        <div className={styles.compactActions}>
          {showModelsButton && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onShowModels(file)}
              className={styles.iconButton}
              title={t('auth_files.models_button')}
              aria-label={t('auth_files.models_button')}
              disabled={disableControls}
            >
              <IconModelCluster size={16} />
            </Button>
          )}
          {!isRuntimeOnly && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDownload(file.name)}
                className={styles.iconButton}
                title={t('auth_files.download_button')}
                aria-label={t('auth_files.download_button')}
                disabled={disableControls}
              >
                <IconDownload size={16} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenPrefixProxyEditor(file)}
                className={styles.iconButton}
                title={t('auth_files.prefix_proxy_button')}
                aria-label={t('auth_files.prefix_proxy_button')}
                disabled={disableControls}
              >
                <IconSettings size={16} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDelete(file.name)}
                className={`${styles.iconButton} ${styles.deleteAction}`}
                title={t('auth_files.delete_button')}
                aria-label={t('auth_files.delete_button')}
                disabled={disableControls || deleting === file.name}
              >
                {deleting === file.name ? <LoadingSpinner size={14} /> : <IconTrash2 size={16} />}
              </Button>
              <ToggleSwitch
                ariaLabel={t('auth_files.status_toggle_label')}
                checked={!file.disabled}
                disabled={disableControls || statusUpdating[file.name] === true}
                onChange={(value) => onToggleStatus(file, value)}
              />
            </>
          )}
        </div>
      </article>
    );
  }

  return (
    <article
      className={`${styles.credentialCard} ${problemClass} ${selected ? styles.fileRowSelected : ''}`}
      aria-label={file.name}
    >
      <header className={styles.cardTop}>
        {isRuntimeOnly ? (
          <span />
        ) : (
          <SelectionCheckbox
            checked={selected}
            onChange={() => onToggleSelect(file.name)}
            ariaLabel={file.name}
          />
        )}
        <div
          className={styles.providerAvatar}
          style={{
            backgroundColor: typeColor.bg,
            color: typeColor.text,
            ...(typeColor.border ? { border: typeColor.border } : {}),
          }}
        >
          {providerIcon ? (
            <img src={providerIcon} alt="" className={styles.providerAvatarImage} />
          ) : (
            <span className={styles.providerAvatarFallback}>
              {typeLabel.slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <div className={styles.cardTitle}>
          <h3 className={styles.fileName} title={file.name}>
            {file.name}
          </h3>
          <span className={styles.accountEmail} title={email || typeLabel}>
            {email && email !== file.name ? email : typeLabel}
          </span>
        </div>
        <div className={styles.cardBadges}>
          {priorityValue !== undefined && (
            <span className={styles.priorityTag} title={t('auth_files.priority_display')}>
              P{priorityValue}
            </span>
          )}
          <span className={`${styles.stateBadge} ${stateBadgeClass}`}>{stateLabel}</span>
        </div>
      </header>

      {noteValue && (
        <div className={styles.noteText} title={noteValue}>
          <span className={styles.noteLabel}>{t('auth_files.note_display')}</span>
          <span className={styles.noteValue}>{noteValue}</span>
        </div>
      )}

      <div className={styles.cardHealth}>
        <div className={styles.cardHealthHeader}>
          <span className={styles.statusPanelLabel}>{t('auth_files.health_status_label')}</span>
          <span className={styles.cardCounts}>
            <span className={styles.statSuccess}>
              {fileStats.success.toLocaleString(i18n.language)} {t('stats.success')}
            </span>
            <span className={styles.statFailure}>
              {fileStats.failure.toLocaleString(i18n.language)} {t('stats.failure')}
            </span>
          </span>
        </div>
        <ProviderStatusBar statusData={statusData} styles={styles} />
      </div>

      {showQuotaLayout && quotaType && (
        <AuthFileQuotaSection file={file} quotaType={quotaType} disableControls={disableControls} />
      )}

      {showKiroQuota && (
        <AuthFileKiroQuota
          key={authIndexKey ?? file.name}
          file={file}
          disableControls={disableControls}
        />
      )}

      {rawStatusMessage && hasStatusWarning && (
        <div className={styles.healthStatusMessage} title={rawStatusMessage} role="alert">
          <IconAlertTriangle className={styles.messageIcon} size={15} />
          <span>{rawStatusMessage}</span>
        </div>
      )}

      <footer className={styles.cardFooter}>
        <div className={styles.cardFooterActions}>
          {showModelsButton && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onShowModels(file)}
              className={styles.iconButton}
              title={t('auth_files.models_button')}
              aria-label={t('auth_files.models_button')}
              disabled={disableControls}
            >
              <IconModelCluster size={16} />
            </Button>
          )}
          {!isRuntimeOnly && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDownload(file.name)}
                className={styles.iconButton}
                title={t('auth_files.download_button')}
                aria-label={t('auth_files.download_button')}
                disabled={disableControls}
              >
                <IconDownload size={16} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenPrefixProxyEditor(file)}
                className={styles.iconButton}
                title={t('auth_files.prefix_proxy_button')}
                aria-label={t('auth_files.prefix_proxy_button')}
                disabled={disableControls}
              >
                <IconSettings size={16} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDelete(file.name)}
                className={`${styles.iconButton} ${styles.deleteAction}`}
                title={t('auth_files.delete_button')}
                aria-label={t('auth_files.delete_button')}
                disabled={disableControls || deleting === file.name}
              >
                {deleting === file.name ? <LoadingSpinner size={14} /> : <IconTrash2 size={16} />}
              </Button>
            </>
          )}
        </div>
        {!isRuntimeOnly && (
          <ToggleSwitch
            label={t('auth_files.status_toggle_label')}
            ariaLabel={t('auth_files.status_toggle_label')}
            checked={!file.disabled}
            disabled={disableControls || statusUpdating[file.name] === true}
            onChange={(value) => onToggleStatus(file, value)}
          />
        )}
      </footer>
    </article>
  );
}
