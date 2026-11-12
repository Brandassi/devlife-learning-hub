package com.devlife.service;

public class MetaVisualService {

    public void exibirMeta(
            int concluidas,
            int metaSemanal){

        double percentual =
                ((double) concluidas /
                        metaSemanal) * 100;

        int blocos =
                (int)(percentual / 20);

        String barra = "";

        for(int i = 0; i < blocos; i++){

            barra += "█";

        }

        for(int i = blocos; i < 5; i++){

            barra += "░";

        }

        System.out.println(
                "Meta: "
                + metaSemanal
                + " aulas"
        );

        System.out.println(
                "Concluídas: "
                + concluidas
        );

        System.out.println();

        System.out.println(
                barra + " "
                + String.format(
                        "%.0f%%",
                        percentual
                )
        );

        System.out.println();

        if(percentual >= 100){

            System.out.println(
                    "🟢 Meta atingida"
            );
        }
        else{

            System.out.println(
                    "🟡 Em andamento"
            );
        }

    }

}