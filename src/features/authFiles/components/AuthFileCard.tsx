import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { SelectionCheckbox } from '@/components/ui/SelectionCheckbox';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  IconActivity,
  IconAlertTriangle,
  IconCheck,
  IconDownload,
  IconModelCluster,
  IconSettings,
  IconTrash2,
  IconX,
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
import type { CredentialTestState } from '@/features/authFiles/credentialTest';
import {
  formatDuration,
  getAuthFileBadge,
  isOverageEnabled,
  needsAttention,
} from '@/features/authFiles/statusBadge';
import { useNow } from '@/hooks/useNow';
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
  testResult?: CredentialTestState;
  onTest?: (name: string) => void;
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
    testResult,
    onTest,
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
  const email = typeof file.email === 'string' ? file.email.trim() : '';

  const priorityValue = parsePriorityValue(file.priority ?? file['priority']);
  const noteValue = typeof file.note === 'string' ? file.note.trim() : '';
  const badge = getAuthFileBadge(file, { runtimeOnly: isRuntimeOnly });
  const badgeLabel =
    badge.kind === 'low_quota' && badge.remainingPercent !== undefined
      ? t('auth_files.badge_low_quota_percent', { percent: Math.round(badge.remainingPercent) })
      : t(`auth_files.badge_${badge.kind}`);
  const now = useNow();
  const resetIn = badge.resetAt ? badge.resetAt.getTime() - now : 0;
  const resetTime = badge.resetAt?.toLocaleString(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const resetText = !badge.resetAt
    ? ''
    : resetIn > 0
      ? t('auth_files.badge_resets_in', { duration: formatDuration(resetIn), time: resetTime })
      : t('auth_files.badge_reset_due', { time: resetTime });
  const badgeTitle = [badge.detail, resetText].filter(Boolean).join('\n') || badgeLabel;
  const stateBadgeClass = {
    success: styles.stateBadgeActive,
    muted: styles.stateBadgeDisabled,
    info: styles.stateBadgeInfo,
    warning: styles.stateBadgeWarning,
    danger: styles.stateBadgeError,
  }[badge.tone];
  // Enabled/Disabled is its own badge and follows the toggle. The second badge names a
  // condition (monthly limit, suspended, ...) and is hidden when there is nothing to add.
  const isDisabled = file.disabled === true;
  const statusPill = isRuntimeOnly ? null : (
    <span
      className={`${styles.stateBadge} ${isDisabled ? styles.stateBadgeDisabled : styles.stateBadgeActive}`}
    >
      {t(isDisabled ? 'auth_files.badge_disabled' : 'auth_files.badge_enabled')}
    </span>
  );
  const showConditionBadge =
    isRuntimeOnly || (badge.kind !== 'enabled' && badge.kind !== 'disabled');
  const testBusy = testResult?.state === 'queued' || testResult?.state === 'running';
  const showMessage = needsAttention(badge) && Boolean(badge.detail);
  const showOverage = !isRuntimeOnly && isOverageEnabled(file);
  const testChip = (() => {
    if (!testResult) return null;
    if (testResult.state === 'queued' || testResult.state === 'running') {
      return (
        <span className={`${styles.testChip} ${styles.testChipPending}`}>
          {testResult.state === 'running' && <LoadingSpinner size={10} />}
          {t(`auth_files.test_${testResult.state}`)}
        </span>
      );
    }
    const time = new Date(testResult.at).toLocaleTimeString(i18n.language, { timeStyle: 'short' });
    if (testResult.state === 'ok') {
      return (
        <span
          className={`${styles.testChip} ${styles.testChipOk}`}
          title={t('auth_files.test_ok_title', { time })}
        >
          <IconCheck size={12} aria-hidden="true" />
          {t('auth_files.test_ok')}
        </span>
      );
    }
    if (testResult.state === 'limited') {
      return (
        <span
          className={`${styles.testChip} ${styles.testChipLimited}`}
          title={`${t('auth_files.test_limited_title', { time })}\n${testResult.message}`}
        >
          <IconAlertTriangle size={12} aria-hidden="true" />
          {t('auth_files.test_limited')}
        </span>
      );
    }
    const stage = testResult.stage ? t(`auth_files.test_stage_${testResult.stage}`) : '';
    const meta = [stage, time].filter(Boolean).join(' · ');
    return (
      <span
        className={`${styles.testChip} ${styles.testChipFailed}`}
        title={`${testResult.message}\n${meta}`}
      >
        <IconX size={12} aria-hidden="true" />
        {testResult.status
          ? t('auth_files.test_failed_status', { status: testResult.status })
          : t('auth_files.test_failed')}
      </span>
    );
  })();
  const problemClass =
    badge.tone === 'danger'
      ? styles.fileRowProblem
      : badge.tone === 'warning'
        ? styles.fileRowWarning
        : '';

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
          {showMessage ? (
            <span
              className={badge.tone === 'warning' ? styles.compactWarning : styles.compactError}
              title={badgeTitle}
            >
              <IconAlertTriangle size={13} aria-hidden="true" />
              {badge.detail}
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
        <span className={styles.badgeGroup}>
          {statusPill}
          {showConditionBadge && (
            <span className={`${styles.stateBadge} ${stateBadgeClass}`} title={badgeTitle}>
              {badgeLabel}
            </span>
          )}
          {testChip}
          {showOverage && (
            <span className={styles.overageTag} title={t('auth_files.badge_overage_hint')}>
              {t('auth_files.badge_overage')}
            </span>
          )}
        </span>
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
          {!isRuntimeOnly && onTest && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onTest(file.name)}
              className={styles.iconButton}
              title={t('auth_files.test_button')}
              aria-label={t('auth_files.test_button')}
              disabled={disableControls || testBusy}
            >
              {testBusy ? <LoadingSpinner size={14} /> : <IconActivity size={16} />}
            </Button>
          )}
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
          <span className={styles.badgeGroup}>
            {statusPill}
            {showConditionBadge && (
              <span className={`${styles.stateBadge} ${stateBadgeClass}`} title={badgeTitle}>
                {badgeLabel}
              </span>
            )}
            {testChip}
            {showOverage && (
              <span className={styles.overageTag} title={t('auth_files.badge_overage_hint')}>
                {t('auth_files.badge_overage')}
              </span>
            )}
          </span>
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

      {showMessage && (
        <div
          className={`${styles.healthStatusMessage} ${
            badge.tone === 'warning' ? styles.healthStatusMessageWarning : ''
          }`}
          title={badgeTitle}
          role={badge.tone === 'danger' ? 'alert' : 'status'}
        >
          <IconAlertTriangle className={styles.messageIcon} size={15} />
          <span>{badgeTitle}</span>
        </div>
      )}

      <footer className={styles.cardFooter}>
        <div className={styles.cardFooterActions}>
          {!isRuntimeOnly && onTest && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onTest(file.name)}
              className={styles.iconButton}
              title={t('auth_files.test_button')}
              aria-label={t('auth_files.test_button')}
              disabled={disableControls || testBusy}
            >
              {testBusy ? <LoadingSpinner size={14} /> : <IconActivity size={16} />}
            </Button>
          )}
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
