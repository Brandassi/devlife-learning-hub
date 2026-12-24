import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { fullPathOf, loginAddressFor } from "../../platform/auth/postLoginRedirect";
import { paths, routePatterns } from "../../routes";
import Login from "./Login";

// What runs before anyone is signed in: the login page and nothing else. The
// learning app, its stores and the synchronization are not even loaded, so
// nothing of the platform is reachable, or reads the browser's data, until the
// server has accepted a session.
export default function LoginApp() {
  const location = useLocation();

  return (
    <Routes>
      <Route path={paths.login} element={<Login />} />

      {/* The old recovery address: nobody is signed in, so it opens the public "Esqueci minha senha". */}
      <Route path={routePatterns.removedRecovery} element={<Navigate to={paths.forgotPassword} replace />} />

      {/* Any other address: the login, remembering the whole of it (path, query and hash) to come back to. */}
      <Route path="*" element={<Navigate to={loginAddressFor(fullPathOf(location))} replace />} />
    </Routes>
  );
}
