import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = async (path) =>
  readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("backup import is revalidated before writing and limits file size before reading", async () => {
  const service = await source("persistence/backupService.ts");
  const validation = await source("persistence/backupValidation.ts");
  const ui = await source("components/navigation/AccountMenu.tsx");

  assert.match(service, /if \(file\.size === 0\)/);
  assert.match(service, /if \(file\.size > 16 \* 1024 \* 1024\)/);
  assert.match(service, /const validated = parseBackup\(JSON\.stringify\(parsed\.backup\), getBackupCatalog\(\)\)/);
  assert.ok(service.indexOf("const validated = parseBackup") < service.indexOf("await localProvider.saveSnapshot(backup)"));
  assert.match(validation, /O arquivo de backup está vazio/);
  assert.match(ui, /await readBackupFile\(file\)/);
  assert.match(ui, /Continuar para substituir dados/);
  assert.match(ui, /Confirmar e restaurar backup/);
  assert.match(ui, /role="alert"/);
  assert.match(ui, /role="status" aria-live="polite"/);
});
test("reconnect starts the queued sync, while automatic retries stop after a bounded backoff", async () => {
  const service = await source("persistence/syncService.ts");
  const engine = await source("persistence/syncEngine.ts");
  const hook = await source("hooks/useSyncStatus.ts");

  assert.match(service, /const MAX_AUTOMATIC_RETRIES = 8/);
  assert.match(service, /failures >= MAX_AUTOMATIC_RETRIES[\s\S]*?Number\.POSITIVE_INFINITY/);
  assert.match(service, /window\.addEventListener\("online", \(\) => \{[\s\S]*?failures = 0;[\s\S]*?nextAttemptAt = 0;[\s\S]*?void runV3\("auto"\)/);
  assert.match(engine, /const current = await readRecords\(\)/);
  assert.match(engine, /const pending = capture\(await readRecords\(\)\)\.ops\.length/);
  assert.match(hook, /useSyncExternalStore\(subscribeToSync, getSyncStatus\)/);

  const errors = await source("persistence/errors.ts");
  const { outputText } = ts.transpileModule(errors, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const { isUnavailable } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
  assert.equal(isUnavailable("SERVER_UNREACHABLE"), true);
  assert.equal(isUnavailable("FORBIDDEN"), false, "permission failures are errors, not offline status");
});

test("conflict choices are explicit, technical keys are hidden and unsaved merge text blocks close", async () => {
  const drawer = await source("components/conflicts/ConflictDrawer.tsx");
  const inspector = await source("components/conflicts/ConflictInspector.tsx");
  const styles = await source("index.css");
  const corporateTheme = await source("theme/bahiaCorporate.css");
  const focusHook = await source("hooks/useDialogFocus.ts");

  assert.match(drawer, /titles\.get\(_key\) \?\? "Anotação de aula"/);
  assert.match(drawer, /hasUnsavedDraft[\s\S]*?Há texto mesclado ainda não salvo/);
  assert.match(drawer, /useDialogFocus\(\s*panel,\s*requestClose,\s*open,?\s*\)/);
  assert.match(drawer, /onClick=\{requestClose\}/);
  assert.match(drawer, /onBack=\{requestBack\}/);
  assert.match(inspector, /"Manter a minha"/);
  assert.match(inspector, /"Adotar a outra"/);
  assert.match(inspector, /"Salvar versão mesclada"/);
  assert.match(inspector, /Seu texto mesclado ainda não foi salvo/);
  assert.match(inspector, /onUnsavedChange\(true\)/);
  assert.match(styles, /\.conflict-drawer__panel\s*\{[^}]*var\(--surface-card/);
  assert.match(styles, /\.conflict-drawer__close\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/);
  assert.match(styles, /\.conflict-back\s*\{[^}]*min-height:\s*44px/);
  assert.match(styles, /\.conflict-actions \.btn\s*\{\s*min-height:\s*44px/);
  assert.match(styles, /\.backup-dialog__file::file-selector-button\s*\{\s*min-height:\s*44px/);
  assert.match(styles, /\.conflict-drawer__panel\s*\{[^}]*width:\s*min\(760px,\s*100%\)/);
  assert.match(styles, /@media \(max-width: 720px\)\s*\{\s*\.conflict-diff\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(focusHook, /event\.key === "Escape"/);
  assert.match(focusHook, /opener\?\.isConnected\) opener\.focus\(\)/);

  const luminance = (hex) => {
    const channels = hex.match(/[a-f\d]{2}/gi).map((part) => parseInt(part, 16) / 255);
    const [r, g, b] = channels.map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (foreground, background) => {
    const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };
  const darkTertiary = styles.match(/--text-tertiary:\s*(#[\da-f]{6})/i)?.[1];
  const darkSurface = styles.match(/--surface-quiet:\s*(#[\da-f]{6})/i)?.[1];
  const corporateTertiary = corporateTheme.match(/--text-tertiary:\s*(#[\da-f]{6})/i)?.[1];
  const corporateSurface = corporateTheme.match(/--bg-subtle:\s*(#[\da-f]{6})/i)?.[1];
  assert.ok(darkTertiary && darkSurface && corporateTertiary && corporateSurface);
  assert.ok(contrast(darkTertiary, darkSurface) >= 4.5, "dark-theme tertiary text meets WCAG AA");
  assert.ok(contrast(corporateTertiary, corporateSurface) >= 4.5, "Bahia Corporate tertiary text meets WCAG AA");
});
