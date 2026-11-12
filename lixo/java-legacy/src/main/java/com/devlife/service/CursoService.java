package com.devlife.service;

import java.util.List;

import com.devlife.model.Aula;
import com.devlife.model.Curso;

public class CursoService {

    public Curso criarCursoJava(
            List<Aula> aulas){

        return new Curso(
                "Java SE Completo - XTI",
                aulas
        );
    }

    public Curso criarCursoDocker(){

    return new Curso(
            "Docker",
            null
        );
    }
    public Curso criarCursoLinux(){

        return new Curso(
            "Linux",
            null
        );
    }
    public Curso criarCursoKubernetes(){

        return new Curso(
            "Kubernetes",
            null
        );
    }
}