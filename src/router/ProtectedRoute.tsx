import { useEffect, useState, type ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { hasStoredSession, useAuthStore } from '@/stores/useAuthStore';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export function ProtectedRoute({ children }: { children: ReactElement }) {
  const { t } = useTranslation();
  const location = useLocation();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const restoreSession = useAuthStore((state) => state.restoreSession);
  const [restoring, setRestoring] = useState(
    () => !useAuthStore.getState().isAuthenticated && hasStoredSession()
  );

  useEffect(() => {
    if (!restoring) return;
    let active = true;

    void restoreSession()
      .catch(() => false)
      .then(() => {
        if (active) setRestoring(false);
      });

    return () => {
      active = false;
    };
  }, [restoreSession, restoring]);

  if (isAuthenticated) return children;

  if (restoring) {
    return (
      <main className="main-content" aria-busy="true">
        <LoadingSpinner />
        <span>{t('common.connecting_status')}</span>
      </main>
    );
  }

  return <Navigate to="/login" replace state={{ from: location }} />;
}
