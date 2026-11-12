package com.devlife.service;

public class EvolucaoService {

    public int xpProximoNivel(int xp){

        if(xp < 100){
            return 100;
        }

        if(xp < 300){
            return 300;
        }

        if(xp < 600){
            return 600;
        }

        if(xp < 1000){
            return 1000;
        }

        return 1500;
    }

    public String proximoNivel(int xp){

        if(xp < 100){
            return "Aprendiz";
        }

        if(xp < 300){
            return "Programador";
        }

        if(xp < 600){
            return "Desenvolvedor";
        }

        if(xp < 1000){
            return "Mestre Java";
        }

        return "Lenda";
    }

    public int xpFaltante(int xp){

        return xpProximoNivel(xp) - xp;
    }

    public String barraProgresso(int xp){

        int maximo;

        if(xp < 100){
            maximo = 100;
        }
        else if(xp < 300){
            maximo = 300;
        }
        else if(xp < 600){
            maximo = 600;
        }
        else{
            maximo = 1000;
        }

        int blocos =
                (int)((double) xp / maximo * 10);

        String barra = "";

        for(int i = 0; i < blocos; i++){

            barra += "█";

        }

        for(int i = blocos; i < 10; i++){

            barra += "░";

        }

        return barra;
    }
}