package com.devlife;

import java.util.List;

import com.devlife.model.Aula;
import com.devlife.model.Curso;

import com.devlife.service.AulaService;
import com.devlife.service.ConquistaService;
import com.devlife.service.CursoService;
import com.devlife.service.DashboardService;
import com.devlife.service.EstatisticasService;
import com.devlife.service.MetaService;
import com.devlife.service.ModuloService;
import com.devlife.service.TempoService;
import com.devlife.service.XpService;
import com.devlife.model.Usuario;
import com.devlife.service.UsuarioService;
import com.devlife.service.ConceitosObsidianService;
import com.devlife.config.Config;




import com.devlife.service.StreakService;
import com.devlife.service.MetaVisualService;
import com.devlife.service.EvolucaoService;
import com.devlife.service.HistoricoEvolucaoService;
import com.devlife.service.RelatorioEvolucaoService;
import com.devlife.service.ConhecimentoObsidianService;

        

public class App {

    public static void main(String[] args) {

        AulaService aulaService =
                new AulaService();

        CursoService cursoService =
                new CursoService();

        EstatisticasService estatisticas =
                new EstatisticasService();

        XpService xpService =
                new XpService();

        TempoService tempoService =
                new TempoService();

        ConquistaService conquistaService =
                new ConquistaService();

        MetaService metaService =
                new MetaService();

        MetaVisualService metaVisualService =
                new MetaVisualService();

        ModuloService moduloService =
                new ModuloService();

        DashboardService dashboardService =
                new DashboardService();
        UsuarioService usuarioService =
                new UsuarioService();
        List<Aula> aulas =
        aulaService.carregarAulas(
                Config.CAMINHO_PLANILHA
        );
        

        

        Curso curso =
                cursoService.criarCursoJava(aulas);


        Usuario usuario =
                usuarioService.criarUsuario(
                        "Gustavo",
                        curso
                );
        StreakService streakService =
                new StreakService();
        
        ConhecimentoObsidianService conhecimentoObsidianService =
                new ConhecimentoObsidianService();
        
        ConceitosObsidianService conceitosObsidianService =
                new ConceitosObsidianService();

       

        EvolucaoService evolucaoService =
                new EvolucaoService();

        int concluidas =
                estatisticas.concluidas(aulas);
        
        HistoricoEvolucaoService historicoEvolucaoService =
                new HistoricoEvolucaoService();
        RelatorioEvolucaoService relatorioEvolucaoService =
                new RelatorioEvolucaoService();

       

        dashboardService.titulo();
                System.out.println(
                "\nUsuário: "
                + usuario.getNome()
        );

        dashboardService.secao(
                "🔥 STREAK"
        );

        streakService.exibirStreak();

        System.out.println(
                "\nCurso Atual: "
                        + curso.getNome()
        );

        dashboardService.listarCursos();
        System.out.println("• " + curso.getNome());


        dashboardService.secao(
                "📊 ESTATÍSTICAS"
        );

        System.out.println(
                "Total de aulas: "
                        + aulas.size()
        );

        System.out.println(
                "Concluídas: "
                        + concluidas
        );

        System.out.println(
                "Pendentes: "
                        + estatisticas.pendentes(aulas)
        );

        System.out.printf(
                "Progresso: %.2f%%\n",
                estatisticas.progresso(aulas)
        );

        Aula proxima =
                estatisticas.proximaAula(aulas);

        if (proxima != null) {

            dashboardService.secao(
                    "🎯 PRÓXIMA AULA"
            );

            System.out.println(
                    proxima.getNumero()
                            + " - "
                            + proxima.getTitulo()
            );

            estatisticas.proximasAulas(aulas);
        }

        dashboardService.secao(
                "📈 PROGRESSÃO"
        );

      

        int xp =
                xpService.calcularXp(aulas);

        System.out.println(
                "XP Total: "
                        + xp
        );
          


        System.out.println(
                "Nível: "
                        + xpService.obterNivel(xp)
        );

        System.out.println();

        System.out.println(
                "Próximo Nível: "
                + evolucaoService.proximoNivel(xp)
        );

        System.out.println(
                "Faltam: "
                + evolucaoService.xpFaltante(xp)
                + " XP"
        );

        System.out.println();

        System.out.println(
                evolucaoService.barraProgresso(xp)
        );

       

        dashboardService.secao(
                "📅 PLANEJAMENTO"
        );

        int metaSemanal = 5;

        dashboardService.secao(
                "🎯 META SEMANAL"
        );

        metaVisualService.exibirMeta(
                concluidas,
                metaSemanal
        );

        

        int aulasRestantes =
                metaService.aulasRestantes(
                        aulas.size(),
                        concluidas
                );

        int semanasNecessarias =
                metaService.semanasNecessarias(
                        aulasRestantes,
                        metaSemanal
                );

        System.out.println(
                "Meta Semanal: "
                        + metaSemanal
                        + " aulas"
        );

        System.out.println(
                "Aulas Restantes: "
                        + aulasRestantes
        );

        System.out.println(
                "Semanas Necessárias: "
                        + semanasNecessarias
        );

        System.out.println(
                "Previsão de Conclusão: "
                        + metaService.previsaoConclusao(
                        semanasNecessarias
                )
        );
        System.out.println(
                "Cursos Cadastrados: "
                + usuario.getQuantidadeCursos()
        );

        dashboardService.secao(
                "⏱️ TEMPO DE ESTUDO"
        );

        int tempoTotal =
                tempoService.tempoTotal(aulas);

        int tempoConcluido =
                tempoService.tempoConcluido(aulas);

        int tempoRestante =
                tempoService.tempoRestante(aulas);

        System.out.println(
                "Tempo Total: "
                        + tempoService.formatarTempo(
                        tempoTotal
                )
        );

        System.out.println(
                "Tempo Concluído: "
                        + tempoService.formatarTempo(
                        tempoConcluido
                )
        );

        System.out.println(
                "Tempo Restante: "
                        + tempoService.formatarTempo(
                        tempoRestante
                )
        );
       

        dashboardService.secao(
                "🏅 CONQUISTAS"
        );

        conquistaService.exibirConquistas(
                concluidas
        );

        dashboardService.secao(
                "📈 EVOLUÇÃO"
        );
        relatorioEvolucaoService.exibirEvolucao();

        dashboardService.secao(
                "📚 MÓDULOS"
        );

        moduloService.exibirModulos(aulas);
       

        historicoEvolucaoService.registrarEvolucao(
                xp,
                concluidas
        );

        

        conhecimentoObsidianService.atualizarConhecimento(
                aulas,
                concluidas,
                proxima
        );
         conceitosObsidianService.gerarConceitos(aulas);
    }

}