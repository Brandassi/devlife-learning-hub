package com.devlife.model;

public class Aula {

    private int numero;
    private String titulo;
    private String duracao;
    private String status;

    public Aula(
            int numero,
            String titulo,
            String duracao,
            String status) {

        this.numero = numero;
        this.titulo = titulo;
        this.duracao = duracao;
        this.status = status;
    }

    public int getNumero() {
        return numero;
    }

    public String getTitulo() {
        return titulo;
    }

    public String getDuracao() {
        return duracao;
    }

    public String getStatus() {
        return status;
    }
}