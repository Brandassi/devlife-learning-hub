package com.devlife.service;

public class DashboardService {

    public void titulo() {

        System.out.println();
        System.out.println("========================================");
        System.out.println("      DEVLIFE LEARNING HUB");
        System.out.println("========================================");
    }

    public void secao(String titulo) {

        System.out.println();
        System.out.println(titulo);
        System.out.println("----------------------------------------");
    }
    public void listarCursos(){

        System.out.println();
        System.out.println(
            "📚 CURSOS"
        );

        System.out.println(
            "----------------------------------------"
        );

    }
    
}