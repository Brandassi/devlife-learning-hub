package com.devlife.service;

import com.devlife.model.Aula;

import java.io.FileWriter;
import java.util.List;

public class ConhecimentoObsidianService {

    private final String CAMINHO_NOTA =
            "/mnt/c/Users/4960049362/"
            + "OneDrive - Grupo Casas Bahia S.A/"
            + "Documentos/Obsidian Vault/"
            + "DevLife Learning OS/"
            + "06 - Conhecimento Java.md";

    private String criarLink(String titulo){

        return "[[" + titulo + "]]";

    }

    public void atualizarConhecimento(
            List<Aula> aulas,
            int concluidas,
            Aula proximaAula
    ) {

        try {

            FileWriter writer =
                    new FileWriter(
                            CAMINHO_NOTA
                    );

            double progresso =
                    ((double) concluidas
                            / aulas.size())
                            * 100;

            writer.write(
                    "# Conhecimento Java\n\n"
            );

            writer.write(
                    "## Progresso\n\n"
            );

            writer.write(
                    concluidas
                    + " / "
                    + aulas.size()
                    + "\n\n"
            );

            writer.write(
                    String.format(
                            "%.2f%%\n\n",
                            progresso
                    )
            );

            String ultimaAula = "Nenhuma";

            for (Aula aula : aulas) {

                if (aula.getStatus()
                        .equalsIgnoreCase("Concluído")) {

                    ultimaAula =
                            aula.getTitulo();
                }
            }

            writer.write(
                    "## Última Aula Concluída\n\n"
                    + ultimaAula
                    + "\n\n"
            );

            writer.write(
                    "## Próxima Aula\n\n"
                    + (proximaAula != null
                    ? proximaAula.getTitulo()
                    : "Curso concluído")
                    + "\n\n"
            );

            writer.write(
                    "---\n\n"
            );

            writer.write(
                    "## Fundamentos\n\n"
            );

            for (Aula aula : aulas) {

                String titulo =
                        aula.getTitulo();

                String tituloLower =
                        titulo.toLowerCase();

                if (tituloLower.contains("introdução")
                        || tituloLower.contains("hardware")
                        || tituloLower.contains("software")
                        || tituloLower.contains("instalação")
                        || tituloLower.contains("configuração")
                        || tituloLower.contains("hello world")
                        || tituloLower.contains("fundamentos")
                        || tituloLower.contains("variáveis")
                        || tituloLower.contains("sintaxe")
                        || tituloLower.contains("tipos")
                        || tituloLower.contains("scanner")
                        || tituloLower.contains("operadores")) {

                    String status =
                            aula.getStatus()
                                    .equalsIgnoreCase("Concluído")
                            ? "✅ "
                            : "⏳ ";

                    writer.write(
                            status
                            + criarLink(titulo)
                            + "\n"
                    );
                }
            }

            writer.write(
                    "\n---\n\n"
            );

            writer.write(
                    "## Estruturas\n\n"
            );

            for (Aula aula : aulas) {

                String titulo =
                        aula.getTitulo()
                                .toLowerCase();

                if (titulo.contains("if")
                        || titulo.contains("switch")
                        || titulo.contains("for")
                        || titulo.contains("foreach")
                        || titulo.contains("while")
                        || titulo.contains("array")) {

                    String status =
                            aula.getStatus()
                                    .equalsIgnoreCase("Concluído")
                            ? "✅ "
                            : "⏳ ";

                    writer.write(
                            status
                            + criarLink(
                                    aula.getTitulo()
                            )
                            + "\n"
                    );
                }
            }

            writer.write(
                    "\n---\n\n"
            );

            writer.write(
                    "## Orientação a Objetos\n\n"
            );

            for (Aula aula : aulas) {

                String titulo =
                        aula.getTitulo()
                                .toLowerCase();

                if (titulo.contains("classe")
                        || titulo.contains("objeto")
                        || titulo.contains("construtor")
                        || titulo.contains("encapsulamento")
                        || titulo.contains("herança")
                        || titulo.contains("heranca")
                        || titulo.contains("polimorfismo")
                        || titulo.contains("sobrescrita")
                        || titulo.contains("interface")
                        || titulo.contains("orientação a objetos")
                        || titulo.contains("oo")) {

                    String status =
                            aula.getStatus()
                                    .equalsIgnoreCase("Concluído")
                            ? "✅ "
                            : "⏳ ";

                    writer.write(
                            status
                            + criarLink(
                                    aula.getTitulo()
                            )
                            + "\n"
                    );
                }
            }

            writer.write(
                    "\n---\n\n"
            );

            writer.write(
                    "## Collections\n\n"
            );

            for (Aula aula : aulas) {

                String titulo =
                        aula.getTitulo()
                                .toLowerCase();

                if (titulo.contains("collection")
                        || titulo.contains("list")
                        || titulo.contains("set")
                        || titulo.contains("map")
                        || titulo.contains("queue")) {

                    String status =
                            aula.getStatus()
                                    .equalsIgnoreCase("Concluído")
                            ? "✅ "
                            : "⏳ ";

                    writer.write(
                            status
                            + criarLink(
                                    aula.getTitulo()
                            )
                            + "\n"
                    );
                }
            }

            writer.write(
                    "\n---\n\n"
            );

            writer.write(
                    "## GUI\n\n"
            );

            for (Aula aula : aulas) {

                String titulo =
                        aula.getTitulo()
                                .toLowerCase();

                if (titulo.contains("gui")
                        || titulo.contains("jframe")
                        || titulo.contains("jpanel")
                        || titulo.contains("jbutton")
                        || titulo.contains("jlabel")) {

                    String status =
                            aula.getStatus()
                                    .equalsIgnoreCase("Concluído")
                            ? "✅ "
                            : "⏳ ";

                    writer.write(
                            status
                            + criarLink(
                                    aula.getTitulo()
                            )
                            + "\n"
                    );
                }
            }

            writer.write(
                    "\n---\n\n"
            );

            writer.write(
                    "## Threads\n\n"
            );

            for (Aula aula : aulas) {

                String titulo =
                        aula.getTitulo()
                                .toLowerCase();

                if (titulo.contains("thread")
                        || titulo.contains("runnable")
                        || titulo.contains("wait")
                        || titulo.contains("notify")) {

                    String status =
                            aula.getStatus()
                                    .equalsIgnoreCase("Concluído")
                            ? "✅ "
                            : "⏳ ";

                    writer.write(
                            status
                            + criarLink(
                                    aula.getTitulo()
                            )
                            + "\n"
                    );
                }
            }

            writer.write(
                    "\n---\n\n"
            );

            writer.write(
                    "## JDBC\n\n"
            );

            for (Aula aula : aulas) {

                String titulo =
                        aula.getTitulo()
                                .toLowerCase();

                if (titulo.contains("jdbc")
                        || titulo.contains("sql")
                        || titulo.contains("oracle")
                        || titulo.contains("sgbd")
                        || titulo.contains("banco")) {

                    String status =
                            aula.getStatus()
                                    .equalsIgnoreCase("Concluído")
                            ? "✅ "
                            : "⏳ ";

                    writer.write(
                            status
                            + criarLink(
                                    aula.getTitulo()
                            )
                            + "\n"
                    );
                }
            }

            writer.close();

            System.out.println(
                    "\n✅ Obsidian atualizado!"
            );

        } catch (Exception e) {

            e.printStackTrace();

        }
    }
}