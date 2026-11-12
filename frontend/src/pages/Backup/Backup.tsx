import ExportBackupCard from "../../components/backup/ExportBackupCard";
import RestoreBackupCard from "../../components/backup/RestoreBackupCard";
import StorageStatusCard from "../../components/backup/StorageStatusCard";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";

export default function Backup() {
  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />

      <h1 className="page-title">Recuperação: backup e armazenamento</h1>

      <p className="page-subtitle">
        Seu progresso fica no navegador. Exporte um backup para não perdê-lo se o armazenamento
        for apagado, restaure-o quando precisar e, se quiser, mantenha uma cópia no MySQL.
      </p>

      <h2 className="home-section-title">Armazenamento</h2>
      <StorageStatusCard />

      <h2 className="home-section-title">Backup</h2>
      <div className="analytics-grid backup-grid">
        <ExportBackupCard />
        <RestoreBackupCard />
      </div>
    </>
  );
}
