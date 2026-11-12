package com.devlife.service;

import java.util.ArrayList;
import java.util.List;

import com.devlife.model.Curso;
import com.devlife.model.Usuario;

public class UsuarioService {

    public Usuario criarUsuario(
            String nome,
            Curso curso){

        List<Curso> cursos =
                new ArrayList<>();

        cursos.add(curso);

        return new Usuario(
                nome,
                cursos
        );
    }

}