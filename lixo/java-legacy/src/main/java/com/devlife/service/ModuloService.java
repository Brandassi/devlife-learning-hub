package com.devlife.service;

import java.util.List;

import com.devlife.model.Aula;

public class ModuloService {

    public void exibirModulos(List<Aula> aulas){

        int fundamentos = 0;
        int estruturas = 0;
        int orientacaoObjetos = 0;
        int gui = 0;
        int collections = 0;
        int threads = 0;
        int jdbc = 0;

        for(Aula aula : aulas){

            String titulo =
                    aula.getTitulo().toLowerCase();

            if(titulo.contains("variáveis")
                    || titulo.contains("tipos")
                    || titulo.contains("scanner")
                    || titulo.contains("operadores")){

                fundamentos++;
            }

            else if(titulo.contains("if")
                    || titulo.contains("switch")
                    || titulo.contains("for")
                    || titulo.contains("while")
                    || titulo.contains("array")){

                estruturas++;
            }

            else if(titulo.contains("herança")
                    || titulo.contains("polimorfismo")
                    || titulo.contains("encapsulamento")
                    || titulo.contains("construtores")
                    || titulo.contains("orientação")){

                orientacaoObjetos++;
            }

            else if(titulo.contains("gui")
                    || titulo.contains("jframe")
                    || titulo.contains("jlabel")){

                gui++;
            }

            else if(titulo.contains("collection")){

                collections++;
            }

            else if(titulo.contains("thread")){

                threads++;
            }

            else if(titulo.contains("jdbc")){

                jdbc++;
            }
        }

        System.out.println();

        System.out.println(
                "Fundamentos: "
                + fundamentos
                + " aulas"
        );

        System.out.println(
                "Estruturas: "
                + estruturas
                + " aulas"
        );

        System.out.println(
                "Orientação a Objetos: "
                + orientacaoObjetos
                + " aulas"
        );

        System.out.println(
                "GUI: "
                + gui
                + " aulas"
        );

        System.out.println(
                "Collections: "
                + collections
                + " aulas"
        );

        System.out.println(
                "Threads: "
                + threads
                + " aulas"
        );

        System.out.println(
                "JDBC: "
                + jdbc
                + " aulas"
        );

    }
}