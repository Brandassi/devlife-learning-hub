package com.devlife.service;

import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.time.LocalDate;

public class HistoricoEvolucaoService {

    private final String ARQUIVO =
            "historico.csv";

    public void registrarEvolucao(
            int xp,
            int concluidas){

        try{

            File arquivo =
                    new File(ARQUIVO);

            boolean novoArquivo =
                    !arquivo.exists();

            FileWriter writer =
                    new FileWriter(
                            arquivo,
                            true
                    );

            if(novoArquivo){

                writer.write(
                        "DATA,XP,CONCLUIDAS\n"
                );
            }

            writer.write(
                    LocalDate.now()
                    + ","
                    + xp
                    + ","
                    + concluidas
                    + "\n"
            );

            writer.close();

        } catch(IOException e){

            e.printStackTrace();

        }
    }

}