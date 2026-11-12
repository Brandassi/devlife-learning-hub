package com.devlife.model;

import java.util.List;

public class Curso {

    private String nome;
    private List<Aula> aulas;

    public Curso(
            String nome,
            List<Aula> aulas){

        this.nome = nome;
        this.aulas = aulas;
    }

    public String getNome() {
        return nome;
    }

    public List<Aula> getAulas() {
        return aulas;
    }
}