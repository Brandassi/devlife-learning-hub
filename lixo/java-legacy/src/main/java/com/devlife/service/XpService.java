package com.devlife.service;

import com.devlife.model.Aula;

import java.util.List;

public class XpService {

    public int calcularXp(List<Aula> aulas){

        int xp = 0;

        for(Aula aula : aulas){

            if(aula.getStatus()
                    .equalsIgnoreCase("Concluído")){

                xp += 10;
            }
        }

        return xp;
    }

    public String obterNivel(int xp){

        if(xp < 100)
            return "Iniciante";

        if(xp < 300)
            return "Aprendiz";

        if(xp < 600)
            return "Programador";

        if(xp < 1000)
            return "Desenvolvedor";

        return "Mestre Java";
    }

}