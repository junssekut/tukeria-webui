import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore, useConfigStore, useModelsStore } from '@/stores';
import { apiKeysApi } from '@/services/api';
import { LiveWire } from '@/features/dashboard/components/LiveWire';
import { ThroughputChart } from '@/features/dashboard/components/ThroughputChart';
import { useDashboardTraffic } from '@/features/dashboard/useDashboardTraffic';
import styles from './DashboardPage.module.scss';

interface QuickStat {
  label: string;
  value: number | string;
  path: string;
  loading?: boolean;
  sublabel?: string;
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const connectionStatus = useAuthStore((state) => state.connectionStatus);
  const serverVersion = useAuthStore((state) => state.serverVersion);
  const serverBuildDate = useAuthStore((state) => state.serverBuildDate);
  const apiBase = useAuthStore((state) => state.apiBase);
  const sample = useDashboardTraffic(apiBase, connectionStatus === 'connected');
  const traffic = sample?.traffic;
  const config = useConfigStore((state) => state.config);

  const models = useModelsStore((state) => state.models);
  const modelsLoading = useModelsStore((state) => state.loading);
  const fetchModelsFromStore = useModelsStore((state) => state.fetchModels);

  const [managementKeys, setManagementKeys] = useState<number | null>(null);

  const apiKeysCache = useRef<string[]>([]);

  useEffect(() => {
    apiKeysCache.current = [];
  }, [apiBase, config?.apiKeys]);

  const normalizeApiKeyList = (input: unknown): string[] => {
    if (!Array.isArray(input)) return [];
    const seen = new Set<string>();
    const keys: string[] = [];

    input.forEach((item) => {
      const record =
        item !== null && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>)
          : null;
      const value =
        typeof item === 'string'
          ? item
          : record
            ? (record['api-key'] ?? record['apiKey'] ?? record.key ?? record.Key)
            : '';
      const trimmed = String(value ?? '').trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      keys.push(trimmed);
    });

    return keys;
  };

  const resolveApiKeysForModels = useCallback(async () => {
    if (apiKeysCache.current.length) {
      return apiKeysCache.current;
    }

    const configKeys = normalizeApiKeyList(config?.apiKeys);
    if (configKeys.length) {
      apiKeysCache.current = configKeys;
      return configKeys;
    }

    try {
      const list = await apiKeysApi.list();
      const normalized = normalizeApiKeyList(list);
      if (normalized.length) {
        apiKeysCache.current = normalized;
      }
      return normalized;
    } catch {
      return [];
    }
  }, [config?.apiKeys]);

  const fetchModels = useCallback(async () => {
    if (connectionStatus !== 'connected' || !apiBase) {
      return;
    }

    try {
      const apiKeys = await resolveApiKeysForModels();
      const primaryKey = apiKeys[0];
      await fetchModelsFromStore(apiBase, primaryKey);
    } catch {
      // Ignore model fetch errors on dashboard
    }
  }, [connectionStatus, apiBase, resolveApiKeysForModels, fetchModelsFromStore]);

  useEffect(() => {
    if (connectionStatus !== 'connected') return;
    let active = true;
    void apiKeysApi.list().then(
      (keys) => {
        if (active) setManagementKeys(keys.length);
      },
      () => {
        if (active) setManagementKeys(null);
      }
    );
    void fetchModels();
    return () => {
      active = false;
    };
  }, [connectionStatus, fetchModels]);

  const quickStats: QuickStat[] = [
    {
      label: t('nav.auth_files'),
      value: sample?.authFileCount ?? '—',
      path: '/auth-files',
      loading: !sample && connectionStatus === 'connected',
      sublabel: t('dashboard.oauth_credentials'),
    },
    {
      label: t('dashboard.available_models'),
      value: modelsLoading ? '-' : models.length,
      path: '/system',
      loading: modelsLoading,
      sublabel: t('dashboard.available_models_desc'),
    },
    {
      label: t('dashboard.management_keys'),
      value: managementKeys ?? '—',
      path: '/config',
      sublabel: t('nav.config_management'),
    },
  ];

  const routingStrategyRaw = config?.routingStrategy?.trim() || '';
  const routingStrategyDisplay = !routingStrategyRaw
    ? '-'
    : routingStrategyRaw === 'round-robin'
      ? t('basic_settings.routing_strategy_round_robin')
      : routingStrategyRaw === 'fill-first'
        ? t('basic_settings.routing_strategy_fill_first')
        : routingStrategyRaw;
  const routingStrategyBadgeClass = !routingStrategyRaw
    ? styles.configBadgeUnknown
    : routingStrategyRaw === 'round-robin'
      ? styles.configBadgeRoundRobin
      : routingStrategyRaw === 'fill-first'
        ? styles.configBadgeFillFirst
        : styles.configBadgeUnknown;

  const connectionLabel = t(
    connectionStatus === 'connected'
      ? 'common.connected_status'
      : connectionStatus === 'connecting'
        ? 'common.connecting_status'
        : 'common.disconnected_status'
  );

  const windowHours = Math.floor((traffic?.windowMinutes ?? 0) / 60);
  const windowMinutes = (traffic?.windowMinutes ?? 0) % 60;
  const window = windowHours
    ? t(windowMinutes ? 'dashboard.window_hm' : 'dashboard.window_h', {
        hours: windowHours,
        minutes: windowMinutes,
      })
    : t('dashboard.window_m', { minutes: windowMinutes });
  const successRate = traffic?.successRate;
  const versionLabel = serverVersion ? `v${serverVersion.trim().replace(/^[vV]+/, '')}` : null;
  const formatCount = (value: number) => value.toLocaleString(i18n.language);

  return (
    <div className={styles.dashboard}>
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          {versionLabel && <span className={styles.trafficMeta}>{versionLabel}</span>}
          <h1 className={styles.heroTitle}>{t('dashboard.title')}</h1>
          <span className={styles.connectionStatus}>
            <span className={styles.statusDot} data-status={connectionStatus} aria-hidden="true" />
            {connectionLabel}
          </span>
          <div className={styles.heroActions}>
            <Link to="/oauth" className={styles.primaryAction}>
              {t('auth_login.kiro_oauth_title')}
            </Link>
            <Link to="/quota" className={styles.quietLink}>
              {t('nav.quota_management')} <span aria-hidden="true">→</span>
            </Link>
            <Link to="/logs" className={styles.quietLink}>
              {t('nav.logs')} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <div className={styles.connectionCard}>
          <div className={styles.connectionHeader}>
            <h2>{t('dashboard.hero_requests_label')}</h2>
          </div>
          <span className={styles.requestTotal}>
            {traffic?.buckets.length ? formatCount(traffic.total) : sample ? '—' : '…'}
          </span>
          {traffic?.buckets.length ? (
            <>
              <p className={styles.trafficMeta}>{t('dashboard.hero_window_meta', { window })}</p>
              <LiveWire
                className={styles.requestSpark}
                points={traffic.buckets.map(({ success, failed }) => success + failed)}
                ariaLabel={t('dashboard.hero_spark_label', { window })}
              />
              <div className={styles.requestLegend}>
                <span>
                  {t('stats.success')} <strong>{formatCount(traffic.totalSuccess)}</strong>
                </span>
                <span>
                  {t('stats.failure')} <strong>{formatCount(traffic.totalFailure)}</strong>
                </span>
              </div>
            </>
          ) : null}
        </div>
      </section>

      <section aria-label={t('dashboard.system_overview')}>
        <div className={styles.metrics}>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>{t('dashboard.success_rate')}</span>
            <span className={styles.metricValue}>
              {successRate == null
                ? '—'
                : (successRate / 100).toLocaleString(i18n.language, {
                    style: 'percent',
                    maximumFractionDigits: 1,
                  })}
            </span>
            {successRate != null && (
              <span className={styles.successMeter} aria-hidden="true">
                <span style={{ width: `${successRate}%` }} />
              </span>
            )}
          </div>
          {quickStats.map((stat) => (
            <Link key={stat.path} to={stat.path} className={styles.metric} aria-busy={stat.loading}>
              <span className={styles.metricLabel}>
                {stat.label}{' '}
                <span className={styles.metricArrow} aria-hidden="true">
                  ↗
                </span>
              </span>
              <span className={styles.metricValue}>{stat.loading ? '…' : stat.value}</span>
              {stat.sublabel && !stat.loading && (
                <span className={styles.metricDetail}>{stat.sublabel}</span>
              )}
            </Link>
          ))}
        </div>
      </section>

      {traffic && (
        <section>
          <h2 className={styles.sectionHeading}>{t('dashboard.traffic_title')}</h2>
          {sample?.partial && traffic.buckets.length > 0 && (
            <p className={styles.trafficNote}>{t('dashboard.traffic_partial')}</p>
          )}
          <ThroughputChart traffic={traffic} />
        </section>
      )}

      {config && (
        <section className={styles.configSection}>
          <h2 className={styles.sectionHeading}>{t('dashboard.current_config')}</h2>
          <div className={styles.configPillGrid}>
            <div className={styles.configPill}>
              <span className={styles.configPillLabel}>{t('basic_settings.debug_enable')}</span>
              <span
                className={`${styles.configPillValue} ${config.debug ? styles.on : styles.off}`}
              >
                {config.debug ? t('common.yes') : t('common.no')}
              </span>
            </div>
            <div className={styles.configPill}>
              <span className={styles.configPillLabel}>
                {t('basic_settings.logging_to_file_enable')}
              </span>
              <span
                className={`${styles.configPillValue} ${config.loggingToFile ? styles.on : styles.off}`}
              >
                {config.loggingToFile ? t('common.yes') : t('common.no')}
              </span>
            </div>
            <div className={styles.configPill}>
              <span className={styles.configPillLabel}>
                {t('basic_settings.retry_count_label')}
              </span>
              <span className={styles.configPillValue}>{config.requestRetry ?? 0}</span>
            </div>
            <div className={styles.configPill}>
              <span className={styles.configPillLabel}>{t('basic_settings.ws_auth_enable')}</span>
              <span
                className={`${styles.configPillValue} ${config.wsAuth ? styles.on : styles.off}`}
              >
                {config.wsAuth ? t('common.yes') : t('common.no')}
              </span>
            </div>
            <div className={styles.configPill}>
              <span className={styles.configPillLabel}>{t('dashboard.routing_strategy')}</span>
              <span className={`${styles.configBadge} ${routingStrategyBadgeClass}`}>
                {routingStrategyDisplay}
              </span>
            </div>
            {config.proxyUrl && (
              <div className={`${styles.configPill} ${styles.configPillWide}`}>
                <span className={styles.configPillLabel}>
                  {t('basic_settings.proxy_url_label')}
                </span>
                <span className={styles.configPillMono}>{config.proxyUrl}</span>
              </div>
            )}
          </div>
          <Link to="/config" className={styles.viewMoreLink}>
            {t('dashboard.edit_settings')} →
          </Link>
        </section>
      )}
      <section className={styles.connectionSection}>
        <div className={styles.connectionHeader}>
          <h2>{t('connection.title')}</h2>
        </div>
        <dl className={styles.connectionDetails}>
          <div>
            <dt>{t('connection.server_address')}</dt>
            <dd>{apiBase || '—'}</dd>
          </div>
          {serverVersion && (
            <div>
              <dt>{t('footer.api_version')}</dt>
              <dd>{versionLabel}</dd>
            </div>
          )}
          {serverBuildDate && (
            <div>
              <dt>{t('footer.build_date')}</dt>
              <dd>{new Date(serverBuildDate).toLocaleDateString(i18n.language)}</dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  );
}
