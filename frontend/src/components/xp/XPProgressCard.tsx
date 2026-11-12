import { useSyncExternalStore } from "react";
import { getXPProgress, subscribeToXP } from "../../services/xpService";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

export default function XPProgressCard() {
  const progress = useSyncExternalStore(
    subscribeToXP,
    getXPProgress,
    getXPProgress,
  );

  return (
    <Card>
      <div className="xp-progress">
        <div>
          <span className="eyebrow">Nível {progress.currentLevel}</span>
          <p className="stat__value">{progress.totalXP} XP</p>
        </div>

        <p className="stat__hint">
          {progress.xpToNextLevel} XP para o nível {progress.currentLevel + 1}
        </p>

        <ProgressBar
          value={(progress.xpInCurrentLevel / progress.xpPerLevel) * 100}
          label={`Progresso no nível ${progress.currentLevel}`}
        />
      </div>
    </Card>
  );
}
