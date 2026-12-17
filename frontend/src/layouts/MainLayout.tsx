import ConflictDrawer from "../components/conflicts/ConflictDrawer";
import BridgeToastHost from "../components/mentorship/BridgeToastHost";
import CourseCompletedModal from "../components/courses/CourseCompletedModal";
import Sidebar from "../components/navigation/Sidebar";
import CommandBarProvider from "../components/search/CommandBarProvider";
import {colors} from "../theme";
interface MainLayoutProps {
  children: React.ReactNode;
}

export default function MainLayout({
  children,
}: MainLayoutProps) {
  return (
    <CommandBarProvider>
    <div className="main-layout" style={{ background: colors.canvas, color: colors.textPrimary }}>
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <Sidebar />

      <main id="main-content" tabIndex={-1} className="main-layout__content">
        <div className="main-layout__inner">
          {children}
        </div>
      </main>

      <ConflictDrawer />
      <CourseCompletedModal />
      <BridgeToastHost />
    </div>
    </CommandBarProvider>
  );
}