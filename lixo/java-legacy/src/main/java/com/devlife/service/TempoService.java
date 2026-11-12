package com.devlife.service;

import com.devlife.model.Aula;

import java.util.List;

public class TempoService {

    public int converterParaSegundos(String tempo){

        String[] partes = tempo.split(":");

        int minutos =
                Integer.parseInt(partes[0]);

        int segundos =
                Integer.parseInt(partes[1]);

        return minutos * 60 + segundos;
    }

    public int tempoTotal(List<Aula> aulas){

        int total = 0;

        for(Aula aula : aulas){

            total += converterParaSegundos(
                    aula.getDuracao()
            );
        }

        return total;
    }

    public int tempoConcluido(List<Aula> aulas){

        int total = 0;

        for(Aula aula : aulas){

            if(aula.getStatus()
                    .equalsIgnoreCase("Concluído")){

                total += converterParaSegundos(
                        aula.getDuracao()
                );
            }
        }

        return total;
    }

    public int tempoRestante(List<Aula> aulas){

        return tempoTotal(aulas)
                - tempoConcluido(aulas);
    }

    public String formatarTempo(int segundosTotais){

        int horas =
                segundosTotais / 3600;

        int minutos =
                (segundosTotais % 3600) / 60;

        return horas + "h "
                + minutos + "min";
    }

}