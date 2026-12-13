import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import MainLayout from "./layouts/MainLayout";
import NotFound from "./components/ui/NotFound";
import RouteGuard from "./components/auth/RouteGuard";
import { useAuth } from "./hooks/useAuth";
import { destinationAfterSignIn } from "./platform/experience/experienceMode";
import { paths, routePatterns } from "./routes";

import AccountSecurity from "./pages/Account/AccountSecurity";
import Home from "./pages/Home/Home";
import Courses from "./pages/Courses/Courses";
import Journey from "./pages/Journey/Journey";
import Knowledge from "./pages/Knowledge/Knowledge";
import Concept from "./pages/Concept/Concept";
import ConceptIndex from "./pages/Concept/ConceptIndex";
import KnowledgeArea from "./pages/KnowledgeArea/KnowledgeArea";
import Analytics from "./pages/Analytics/Analytics";
import Timeline from "./pages/Timeline/Timeline";
import Session from "./pages/Session/Session";
import Platform from "./pages/Platform/Platform";
import PlatformAnalytics from "./pages/PlatformAnalytics/PlatformAnalytics";
import Users from "./pages/Users/Users";
import Roles from "./pages/Roles/Roles";
import ManagerView from "./pages/Manager/ManagerView";
import PlaybookView from "./pages/Playbook/PlaybookView";
import IncidentLabView from "./pages/IncidentLab/IncidentLabView";
import ApiGovernanceView from "./pages/ApiGovernance/ApiGovernanceView";
import GlossaryView from "./pages/Glossary/GlossaryView";
import StudyNotesView from "./pages/StudyNotes/StudyNotesView";
import DrillCardsView from "./pages/DrillCards/DrillCardsView";

export default function App() {
  const { session } = useAuth();
  const location = useLocation();

  return (
    <MainLayout>
      <Routes>

        {/* Somebody already signed in has no use for the login page. */}
        <Route
          path={routePatterns.login}
          element={<Navigate to={destinationAfterSignIn(session, new URLSearchParams(location.search).get("next"))} replace />}
        />

        {/* Pages that no longer exist (the data lives in Firebase): old bookmarks go to the Platform. */}
        {[routePatterns.removedBackup, routePatterns.removedDevices, routePatterns.removedSync].map((path) => (
          <Route key={path} path={path} element={<Navigate to={paths.platform} replace />} />
        ))}

        {/* Somebody signed in who opens the old recovery address changes the password in Minha conta. */}
        <Route path={routePatterns.removedRecovery} element={<Navigate to={paths.accountSecurity} replace />} />

        <Route
          path={routePatterns.graph}
          element={<Navigate to={paths.journey} replace />}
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
            path={routePatterns.accountSecurity}
            element={<AccountSecurity />}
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
    </MainLayout>
  );
}
