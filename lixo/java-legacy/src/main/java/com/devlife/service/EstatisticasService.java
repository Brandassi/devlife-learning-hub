package com.devlife.service;

import java.util.List;

import com.devlife.model.Aula;

public class EstatisticasService {

    public int concluidas(List<Aula> aulas){

        int total = 0;

        for(Aula aula : aulas){

            if(aula.getStatus()
                    .trim()
                    .equalsIgnoreCase("Concluído")){

                total++;

                System.out.println(
                        "CONCLUIDA -> "
                        + aula.getTitulo()
                );
            }
        }

        System.out.println(
                "\nTOTAL: "
                + total
        );

        return total;
    }

    public int pendentes(List<Aula> aulas){

        int total = 0;

        for(Aula aula : aulas){

            if(aula.getStatus()
                .trim()
                    .equalsIgnoreCase("Pendente")){

                total++;
            }
        }

        return total;
    }

    public double progresso(List<Aula> aulas){

        int concluidas =
                concluidas(aulas);

        return (double) concluidas
                * 100
                / aulas.size();
    }

    public Aula proximaAula(List<Aula> aulas){

        for(Aula aula : aulas){

            if(aula.getStatus()
                    .trim()
                    .equalsIgnoreCase("Pendente")){

                return aula;
            }
        }

        return null;
    }

    public void proximasAulas(List<Aula> aulas){

        int contador = 0;
        boolean primeiraEncontrada = false;

        System.out.println(
                "\nFila de Estudos:\n"
        );

        for(Aula aula : aulas){

            if(aula.getStatus()
                    .trim()
                    .equalsIgnoreCase("Pendente")){

                if(!primeiraEncontrada){

                    primeiraEncontrada = true;
                    continue;
                }

                System.out.println(
                        aula.getNumero()
                        + " - "
                        + aula.getTitulo()
                );

                contador++;

                if(contador == 5){
                    break;
                }
            }
        }
    }
}