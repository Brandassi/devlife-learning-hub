package com.devlife.service;

import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.util.Scanner;

public class StreakService {

    private final String ARQUIVO =
            "streak.txt";

    public int obterStreak() {

        try {

            File arquivo =
                    new File(ARQUIVO);

            if (!arquivo.exists()) {

                FileWriter writer =
                        new FileWriter(arquivo);

                writer.write("1");

                writer.close();

                return 1;
            }

            Scanner scanner =
                    new Scanner(arquivo);

            int streak =
                    scanner.nextInt();

            scanner.close();

            return streak;

        } catch (Exception e) {

            e.printStackTrace();

            return 1;
        }
    }

    public void exibirStreak() {

        int streak =
                obterStreak();

        System.out.println(
                "Dias consecutivos: "
                + streak
        );
    }

}