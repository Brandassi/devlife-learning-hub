package com.devlife.service;

import java.time.LocalDate;

public class MetaService {

    public int aulasRestantes(
            int total,
            int concluidas){

        return total - concluidas;
    }

    public int semanasNecessarias(
            int aulasRestantes,
            int metaSemanal){

        return (int) Math.ceil(
                (double) aulasRestantes
                        / metaSemanal
        );
    }

    public LocalDate previsaoConclusao(
            int semanasNecessarias){

        return LocalDate.now()
                .plusWeeks(
                        semanasNecessarias
                );
    }

}