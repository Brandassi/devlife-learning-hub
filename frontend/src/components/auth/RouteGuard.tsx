import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { canAccessRoute, isManager } from "../../platform/identity/permissions";
import { paths } from "../../routes";
import Forbidden from "./Forbidden";

// Protects every route it wraps. Nobody signed in goes to /login (and comes back
// to where they were going); somebody signed in whose role does not allow the
// route sees that it is restricted. The table it reads is ROUTE_RULES.
//
// This is the first line only. The server refuses the requests of a page its
// user may not use, whatever the browser shows.
export default function RouteGuard() {
  const { session, signedIn } = useAuth();
  const location = useLocation();

  if (!signedIn) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);

    return <Navigate to={`${paths.login}?next=${next}`} replace />;
  }

  if (isManager(session) && location.pathname !== paths.manager && !location.pathname.startsWith(`${paths.manager}/`) && location.pathname !== paths.glossary) {
    return <Navigate to={paths.manager} replace />;
  }

  if (!canAccessRoute(session, location.pathname)) {
    return <Forbidden />;
  }

  return <Outlet />;
}
