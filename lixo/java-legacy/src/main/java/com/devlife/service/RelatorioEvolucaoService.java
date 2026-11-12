package com.devlife.service;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Scanner;

public class RelatorioEvolucaoService {

    private final String ARQUIVO =
            "historico.csv";

    public void exibirEvolucao() {

        try {

            File arquivo =
                    new File(ARQUIVO);

            if(!arquivo.exists()){

                System.out.println(
                        "Histórico não encontrado."
                );

                return;
            }

            List<String> linhas =
                    new ArrayList<>();

            Scanner scanner =
                    new Scanner(arquivo);

            while(scanner.hasNextLine()){

                linhas.add(
                        scanner.nextLine()
                );

            }

            scanner.close();

            if(linhas.size() < 2){

                System.out.println(
                        "Poucos dados para análise."
                );

                return;
            }

            String atual =
                    linhas.get(
                            linhas.size() - 1
                    );

            String[] partesAtuais =
                    atual.split(",");

            int xpAtual =
                    Integer.parseInt(
                            partesAtuais[1]
                    );

            int concluidasAtual =
                    Integer.parseInt(
                            partesAtuais[2]
                    );

            int xpAnterior = 0;
            int concluidasAnterior = 0;

            if(linhas.size() > 2){

                String anterior =
                        linhas.get(
                                linhas.size() - 2
                        );

                String[] partesAnteriores =
                        anterior.split(",");

                xpAnterior =
                        Integer.parseInt(
                                partesAnteriores[1]
                        );

                concluidasAnterior =
                        Integer.parseInt(
                                partesAnteriores[2]
                        );
            }

            System.out.println(
                    "XP Atual: "
                    + xpAtual
            );

            System.out.println(
                    "XP Anterior: "
                    + xpAnterior
            );

            System.out.println(
                    "Ganho de XP: +"
                    + (xpAtual - xpAnterior)
            );

            System.out.println();

            System.out.println(
                    "Aulas Concluídas Ganhas: +"
                    + (
                      concluidasAtual
                      - concluidasAnterior
                    )
            );

        } catch(Exception e){

            e.printStackTrace();

        }
    }
}