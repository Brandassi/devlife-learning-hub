package com.devlife.model;

import java.util.List;

public class Usuario {

    private String nome;

    private List<Curso> cursos;

    public Usuario(
            String nome,
            List<Curso> cursos){

        this.nome = nome;
        this.cursos = cursos;
    }

    public String getNome() {
        return nome;
    }

    public List<Curso> getCursos() {
        return cursos;
    }

    public int getQuantidadeCursos(){

        return cursos.size();

    }

}