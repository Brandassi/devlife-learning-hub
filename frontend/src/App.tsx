import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import MainLayout from "./layouts/MainLayout";
import NotFound from "./components/ui/NotFound";
import RouteGuard from "./components/auth/RouteGuard";
import { useAuth } from "./hooks/useAuth";
import { startingPointFor } from "./platform/experience/experienceMode";
import { paths, routePatterns } from "./routes";

import Home from "./pages/Home/Home";
import Courses from "./pages/Courses/Courses";
import Journey from "./pages/Journey/Journey";
import Knowledge from "./pages/Knowledge/Knowledge";
import Concept from "./pages/Concept/Concept";
import ConceptIndex from "./pages/Concept/ConceptIndex";
import KnowledgeArea from "./pages/KnowledgeArea/KnowledgeArea";

const Analytics = lazy(() => import("./pages/Analytics/Analytics"));
const Timeline = lazy(() => import("./pages/Timeline/Timeline"));
const Session = lazy(() => import("./pages/Session/Session"));
const Platform = lazy(() => import("./pages/Platform/Platform"));
const PlatformAnalytics = lazy(() => import("./pages/PlatformAnalytics/PlatformAnalytics"));
const Users = lazy(() => import("./pages/Users/Users"));
const Roles = lazy(() => import("./pages/Roles/Roles"));
const ManagerView = lazy(() => import("./pages/Manager/ManagerView"));
const PlaybookView = lazy(() => import("./pages/Playbook/PlaybookView"));
const IncidentLabView = lazy(() => import("./pages/IncidentLab/IncidentLabView"));
const ApiGovernanceView = lazy(() => import("./pages/ApiGovernance/ApiGovernanceView"));
const GlossaryView = lazy(() => import("./pages/Glossary/GlossaryView"));
const StudyNotesView = lazy(() => import("./pages/StudyNotes/StudyNotesView"));
const DrillCardsView = lazy(() => import("./pages/DrillCards/DrillCardsView"));

function PageLoading() {
  return (
    <p className="page-loading" role="status" aria-live="polite">
      Carregando página…
    </p>
  );
}

export default function App() {
  const { mode, signedIn } = useAuth();

  return (
    <MainLayout>
      <Suspense fallback={<PageLoading />}>
      <Routes>

        {/* Somebody already signed in has no use for the login page. */}
        <Route
          path={routePatterns.login}
          element={signedIn ? <Navigate to={mode ? startingPointFor(mode) : paths.home} replace /> : null}
        />

        {/* Old bookmarks redirect to the Platform, where this information now lives in Firebase. */}
        {[routePatterns.removedBackup, routePatterns.removedDevices, routePatterns.removedRecovery, routePatterns.removedSync].map((path) => (
          <Route
            key={path}
            path={path}
            element={
              <Navigate
                to={paths.platform}
                replace
                state={{ redirectNotice: "Esta página foi descontinuada e seus dados agora ficam no Firebase. Você foi levado ao Centro de Controle da Plataforma." }}
              />
            }
          />
        ))}

        <Route
          path={routePatterns.graph}
          element={
            <Navigate
              to={paths.journey}
              replace
              state={{ redirectNotice: "A visualização do mapa foi incorporada à Jornada. Você foi levado à Jornada de aprendizagem." }}
            />
          }
        />

        {/* Every other route needs a session; the ones that need more say so in
            ROUTE_RULES (platform/identity/permissions), which the guard reads. */}
        <Route element={<RouteGuard />}>

          <Route
            path={routePatterns.home}
            element={<Home />}
          />

          <Route
            path={routePatterns.courses}
            element={<Courses />}
          />

          <Route
            path={routePatterns.journey}
            element={<Journey />}
          />

          <Route
            path={routePatterns.knowledge}
            element={<Knowledge />}
          />

          <Route
            path={routePatterns.knowledgeAreaIndex}
            element={<Navigate to={paths.knowledge} replace />}
          />

          <Route
            path={routePatterns.knowledgeArea}
            element={<KnowledgeArea />}
          />

          <Route
            path={routePatterns.conceptIndex}
            element={<ConceptIndex />}
          />

          <Route
            path={routePatterns.concept}
            element={<Concept />}
          />

          <Route
            path={routePatterns.analytics}
            element={<Analytics />}
          />

          <Route
            path={routePatterns.playbook}
            element={<PlaybookView />}
          />

          <Route
            path={routePatterns.incidents}
            element={<IncidentLabView />}
          />

          <Route
            path={routePatterns.apiGovernance}
            element={<ApiGovernanceView />}
          />

          <Route
            path={routePatterns.glossary}
            element={<GlossaryView />}
          />

          <Route
            path={routePatterns.studyNotes}
            element={<StudyNotesView />}
          />

          <Route
            path={routePatterns.drillCards}
            element={<DrillCardsView />}
          />

          <Route
            path={routePatterns.manager}
            element={<ManagerView />}
          />

          <Route
            path={routePatterns.timeline}
            element={<Timeline />}
          />

          <Route
            path={routePatterns.session}
            element={<Session />}
          />

          {/* The Platform Control Center: administrators only. */}
          <Route
            path={routePatterns.platform}
            element={<Platform />}
          />

          <Route
            path={routePatterns.platformAnalytics}
            element={<PlatformAnalytics />}
          />

          <Route
            path={routePatterns.users}
            element={<Users />}
          />

          <Route
            path={routePatterns.roles}
            element={<Roles />}
          />

          <Route
            path="*"
            element={<NotFound />}
          />

        </Route>

      </Routes>
      </Suspense>
    </MainLayout>
  );
}
