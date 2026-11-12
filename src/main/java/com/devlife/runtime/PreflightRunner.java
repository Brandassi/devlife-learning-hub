package com.devlife.runtime;

import com.devlife.persistence.StorageConfig;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

// Ponto de entrada das verificações de MySQL. Imprime um objeto JSON por passo na saída
// padrão (é o que o launcher, runtime/devlife.mjs, lê) e termina com código 1 quando um
// passo falha:
//
//   {"step":"mysql","ok":true,"detail":"devlife@localhost:3306/devlife","what":"","why":"","fix":[]}
public final class PreflightRunner {

    private PreflightRunner() {
    }

    // As classes que o launcher exige que carreguem, nesta ordem, depois de cada compilação.
    static final String[] REQUIRED_CLASSES = {
        "com.devlife.runtime.PreflightRunner",
        "com.devlife.persistence.StorageServerRunner",
        "com.devlife.runtime.RuntimeMonitor",
        "com.devlife.persistence.OwnershipMigration",
    };

    // --verify-classes: tenta carregar cada classe exigida (sem inicializá-la) com o mesmo class loader
    // e classpath com que a ponte roda; uma linha JSON por classe; código 1 se alguma falha.
    private static void verifyClasses() {
        ObjectMapper json = new ObjectMapper();
        boolean failed = false;

        for (String name : REQUIRED_CLASSES) {
            ObjectNode line = json.createObjectNode();

            line.put("class", name);

            try {
                Class.forName(name, false, PreflightRunner.class.getClassLoader());
                line.put("loaded", true);
            } catch (ClassNotFoundException | LinkageError e) {
                failed = true;
                line.put("loaded", false);
                line.put("error", e.getClass().getSimpleName() + ": " + e.getMessage());
            }

            System.out.println(line);
        }

        System.exit(failed ? 1 : 0);
    }

    public static void main(String[] args) throws Exception {
        if (args.length > 0 && args[0].equals("--verify-classes")) {
            verifyClasses();
        }

        StorageConfig config = StorageConfig.load();
        ObjectMapper json = new ObjectMapper();
        boolean failed = false;

        for (Preflight.Result result : Preflight.run(config)) {
            ObjectNode line = json.createObjectNode();
            ArrayNode fix = line.putArray("fix");

            line.put("step", result.step());
            line.put("ok", result.ok());
            line.put("detail", result.detail());
            line.put("what", result.what());
            line.put("why", result.why());
            result.fix().forEach(fix::add);
            line.put("reason", result.reason());
            System.out.println(json.writeValueAsString(line));

            if (!result.ok()) {
                failed = true;
                RuntimeLog.error("preflight-failed", result.step() + ": " + result.what() + " - " + result.why());
            }
        }

        System.exit(failed ? 1 : 0);
    }
}
