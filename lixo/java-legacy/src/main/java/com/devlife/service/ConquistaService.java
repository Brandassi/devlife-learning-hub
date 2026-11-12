package com.devlife.service;
public class ConquistaService {

    public void exibirConquistas(int concluidas){

        System.out.println();

        if(concluidas >= 1){

            System.out.println(
                    "✅ Primeiros Passos"
            );
        }else{

            System.out.println(
                    "🔒 Primeiros Passos"
            );
        }

        if(concluidas >= 10){

            System.out.println(
                    "✅ Aprendiz Java"
            );
        }else{

            System.out.println(
                    "🔒 Aprendiz Java (10 aulas)"
            );
        }

        if(concluidas >= 25){

            System.out.println(
                    "✅ Programador Java"
            );
        }else{

            System.out.println(
                    "🔒 Programador Java (25 aulas)"
            );
        }

        if(concluidas >= 50){

            System.out.println(
                    "✅ Especialista Java"
            );
        }else{

            System.out.println(
                    "🔒 Especialista Java (50 aulas)"
            );
        }

        if(concluidas >= 116){

            System.out.println(
                    "✅ Mestre do Curso"
            );
        }else{

            System.out.println(
                    "🔒 Mestre do Curso (116 aulas)"
            );
        }
    }
}