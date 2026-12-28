import { lazy, Suspense } from "react";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import BridgeToastHost from "../components/mentorship/BridgeToastHost";
import CourseCompletedModal from "../components/courses/CourseCompletedModal";
import Sidebar from "../components/navigation/Sidebar";
import CommandBarProvider from "../components/search/CommandBarProvider";
import { useAuth } from "../hooks/useAuth";
import usePageTitle from "../hooks/usePageTitle";
import { resetScrollPositionOnRouteChange } from "../hooks/useScrollToHash";
import { persistenceConfig } from "../persistence/config";
import { paths } from "../routes";
import {colors} from "../theme";

const ConflictDrawer = lazy(() => import("../components/conflicts/ConflictDrawer"));

interface MainLayoutProps {
  children: React.ReactNode;
}

export default function MainLayout({
  children,
}: MainLayoutProps) {
  const { signedIn } = useAuth();
  const location = useLocation();
  usePageTitle();

  useEffect(() => {
    if (!signedIn) {
      if (location.pathname !== paths.login) {
        window.location.assign(paths.login);
      }
      return;
    }
    if (!location.hash) {
      document.getElementById("main-content")?.focus();
      resetScrollPositionOnRouteChange(location.hash);
    }
  }, [location.hash, location.pathname, signedIn]);

  if (!signedIn) {
    return (
      <div
        className="main-layout main-layout--signed-out"
        data-auth-state="signed-out"
        style={{ background: colors.canvas, color: colors.textPrimary }}
        role="status"
        aria-live="polite"
      />
    );
  }

  const navigationState: unknown = location.state;
  const redirectNotice =
    typeof navigationState === "object" &&
    navigationState !== null &&
    "redirectNotice" in navigationState &&
    typeof navigationState.redirectNotice === "string"
      ? navigationState.redirectNotice
      : null;

  return (
    <CommandBarProvider>
    <div className="main-layout" style={{ background: colors.canvas, color: colors.textPrimary }}>
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <Sidebar />

      <main id="main-content" tabIndex={-1} className="main-layout__content">
        <div className="main-layout__inner">
          {redirectNotice && <p className="route-redirect-notice" role="status">{redirectNotice}</p>}
          {children}
        </div>
      </main>

      {persistenceConfig.mode !== "local" && (
        <Suspense fallback={null}>
          <ConflictDrawer />
        </Suspense>
      )}
      <CourseCompletedModal />
      <BridgeToastHost />
    </div>
    </CommandBarProvider>
  );
}