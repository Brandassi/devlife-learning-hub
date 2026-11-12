package com.devlife.service;

import java.io.File;
import java.io.FileWriter;
import java.util.List;

import com.devlife.model.Aula;

public class ConceitosObsidianService {

    private final String PASTA_CONCEITOS =
            "/mnt/c/Users/4960049362/"
            + "OneDrive - Grupo Casas Bahia S.A/"
            + "Documentos/Obsidian Vault/"
            + "DevLife Learning OS/"
            + "Conceitos/";

    public void gerarConceitos(
            List<Aula> aulas){

        try{

            File pasta =
                    new File(
                            PASTA_CONCEITOS
                    );

            pasta.mkdirs();

            for(Aula aula : aulas){

                if(!aula.getStatus()
                        .equalsIgnoreCase("Concluído")){

                    continue;

                }

                criarConceito(
                        aula.getTitulo()
                );
            }

        }catch(Exception e){

            e.printStackTrace();

        }

    }

    private void criarConceito(
            String titulo){

        try{

            String nomeArquivo =
                    titulo
                    .replace("/", "-")
                    .replace(":", "")
                    .replace("?", "")
                    .replace("*", "")
                    + ".md";

            File arquivo =
                    new File(
                            PASTA_CONCEITOS
                            + nomeArquivo
                    );

            if(arquivo.exists()){

                return;

            }

            FileWriter writer =
                    new FileWriter(
                            arquivo
                    );

            writer.write(
                    "# "
                    + titulo
                    + "\n\n"
            );

            writer.write(
                    "## Origem\n\n"
            );

            writer.write(
                    "Curso Java\n\n"
            );

            writer.write(
                    "## Status\n\n"
            );

            writer.write(
                    "✅ Estudado\n\n"
            );

            writer.write(
                    "## Observações\n\n"
            );

            writer.write(
                    "- Adicionar anotações futuramente.\n"
            );

            writer.write(
                    "\n## Relacionado\n\n"
            );

            if(titulo.toLowerCase().contains("herança")
                    || titulo.toLowerCase().contains("heranca")){

                writer.write(
                        "- [[Encapsulamento]]\n"
                );

                writer.write(
                        "- [[Construtores]]\n"
                );

                writer.write(
                        "- [[Polimorfismo]]\n"
                );
            }

            if(titulo.toLowerCase().contains("encapsulamento")){

                writer.write(
                        "- [[Construtores]]\n"
                );

                writer.write(
                        "- [[Herança]]\n"
                );
            }

            if(titulo.toLowerCase().contains("construtor")){

                writer.write(
                        "- [[Encapsulamento]]\n"
                );

                writer.write(
                        "- [[Herança]]\n"
                );
            }

            if(titulo.toLowerCase().contains("polimorfismo")){

                writer.write(
                        "- [[Herança]]\n"
                );

                writer.write(
                        "- [[Interfaces]]\n"
                );
            }

            if(titulo.toLowerCase().contains("interface")){

                writer.write(
                        "- [[Polimorfismo]]\n"
                );

                writer.write(
                        "- [[Herança]]\n"
                );
            }

            writer.close();

        }catch(Exception e){

            e.printStackTrace();

        }

    }

}