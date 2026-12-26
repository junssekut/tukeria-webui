import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { SelectionCheckbox } from '@/components/ui/SelectionCheckbox';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  IconDownload,
  IconInfo,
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
import { formatFileSize } from '@/utils/format';
import {
  QUOTA_PROVIDER_TYPES,
  formatModified,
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

  const showQuotaLayout = Boolean(quotaType) && !isRuntimeOnly && !compact;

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
        ? t('auth_files.health_status_warning')
        : rawStatusMessage
          ? t('auth_files.health_status_healthy')
          : t('auth_files.status_toggle_label');
  const stateBadgeClass = isRuntimeOnly
    ? styles.stateBadgeVirtual
    : file.disabled
      ? styles.stateBadgeDisabled
      : hasStatusWarning
        ? styles.stateBadgeWarning
        : styles.stateBadgeActive;

  return (
    <article
      className={`${styles.fileRow} ${compact ? styles.fileRowCompact : ''} ${selected ? styles.fileRowSelected : ''}`}
      aria-label={file.name}
    >
      <div className={styles.fileIdentity}>
        <div className={styles.cardHeader}>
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
          <div className={styles.cardHeaderContent}>
            <h3 className={styles.fileName} title={file.name}>
              {file.name}
            </h3>
            {email && email !== file.name && (
              <span className={styles.accountEmail} title={email}>
                {email}
              </span>
            )}
            <div className={styles.cardBadgeRow}>
              <span className={styles.typeBadge}>{typeLabel}</span>
              <span className={`${styles.stateBadge} ${stateBadgeClass}`}>{stateLabel}</span>
            </div>
            {!compact && noteValue && (
              <div className={styles.noteText} title={noteValue}>
                <span className={styles.noteLabel}>{t('auth_files.note_display')}</span>
                <span className={styles.noteValue}>{noteValue}</span>
              </div>
            )}
          </div>
          {!isRuntimeOnly && (
            <SelectionCheckbox
              checked={selected}
              onChange={() => onToggleSelect(file.name)}
              className={styles.cardSelection}
              ariaLabel={file.name}
            />
          )}
        </div>

        <div className={`${styles.cardMeta} ${compact ? styles.cardMetaCompact : ''}`}>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>{t('auth_files.file_size')}</span>
            <span className={styles.metaValue}>{file.size ? formatFileSize(file.size) : '-'}</span>
          </div>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>{t('auth_files.file_modified')}</span>
            <span className={styles.metaValue}>{formatModified(file)}</span>
          </div>
          {priorityValue !== undefined && (
            <div className={`${styles.metaItem} ${styles.priorityBadge}`}>
              <span className={styles.metaLabel}>{t('auth_files.priority_display')}</span>
              <span className={`${styles.metaValue} ${styles.priorityValue}`}>{priorityValue}</span>
            </div>
          )}
        </div>

        {rawStatusMessage && hasStatusWarning && (
          <div className={styles.healthStatusMessage} title={rawStatusMessage}>
            <IconInfo className={styles.messageIcon} size={14} />
            <span>{rawStatusMessage}</span>
          </div>
        )}
      </div>

      <div className={styles.fileUsage}>
        <div className={`${styles.cardInsights} ${compact ? styles.cardInsightsCompact : ''}`}>
          <div className={styles.activityHeader}>
            <span className={styles.statusPanelLabel}>{t('auth_files.health_status_label')}</span>
            <div className={styles.cardStats}>
              <span className={styles.statSuccess}>
                {t('stats.success')}{' '}
                <strong>{fileStats.success.toLocaleString(i18n.language)}</strong>
              </span>
              <span className={styles.statFailure}>
                {t('stats.failure')}{' '}
                <strong>{fileStats.failure.toLocaleString(i18n.language)}</strong>
              </span>
            </div>
          </div>
          <ProviderStatusBar statusData={statusData} styles={styles} />

          {showQuotaLayout && quotaType && (
            <AuthFileQuotaSection
              file={file}
              quotaType={quotaType}
              disableControls={disableControls}
            />
          )}
        </div>

        {showKiroQuota && (
          <AuthFileKiroQuota
            key={authIndexKey ?? file.name}
            file={file}
            disableControls={disableControls}
          />
        )}
      </div>

      <div className={styles.cardActions}>
        <div className={styles.cardActionsMain}>
          {showModelsButton && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onShowModels(file)}
              className={styles.modelsActionButton}
              title={t('auth_files.models_button', { defaultValue: '模型' })}
              disabled={disableControls}
            >
              <>
                <span className={styles.modelsActionIconWrap}>
                  <IconModelCluster className={styles.actionIcon} size={16} />
                </span>
                <span className={styles.actionButtonLabel}>
                  {t('auth_files.models_button', { defaultValue: '模型' })}
                </span>
              </>
            </Button>
          )}
          {!isRuntimeOnly && (
            <div className={styles.cardUtilityActions}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDownload(file.name)}
                className={styles.iconButton}
                title={t('auth_files.download_button')}
                aria-label={t('auth_files.download_button')}
                disabled={disableControls}
              >
                <IconDownload className={styles.actionIcon} size={16} />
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
                <IconSettings className={styles.actionIcon} size={16} />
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
                {deleting === file.name ? (
                  <LoadingSpinner size={14} />
                ) : (
                  <IconTrash2 className={styles.actionIcon} size={16} />
                )}
              </Button>
            </div>
          )}
        </div>
        {!isRuntimeOnly && (
          <div className={styles.statusToggle}>
            <span className={styles.statusToggleLabel}>{t('auth_files.status_toggle_label')}</span>
            <ToggleSwitch
              ariaLabel={t('auth_files.status_toggle_label')}
              checked={!file.disabled}
              disabled={disableControls || statusUpdating[file.name] === true}
              onChange={(value) => onToggleStatus(file, value)}
            />
          </div>
        )}
      </div>
    </article>
  );
}
