package com.devlife.service;

import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.List;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import com.devlife.model.Aula;

public class AulaService {

    public List<Aula> carregarAulas(String caminho) {

        List<Aula> aulas = new ArrayList<>();

        try {

            FileInputStream arquivo =
                    new FileInputStream(caminho);

            Workbook workbook =
                    new XSSFWorkbook(arquivo);

            Sheet sheet =
                    workbook.getSheet("Aulas");

            for (int i = 4; i <= sheet.getLastRowNum(); i++) {

                Row row = sheet.getRow(i);

                if(row == null){
                    continue;
                }

                Cell numeroCell = row.getCell(0);
                Cell tituloCell = row.getCell(1);
                Cell duracaoCell = row.getCell(2);
                Cell statusCell = row.getCell(3);

                if(tituloCell == null){
                    continue;
                }

                int numero =
                        (int) numeroCell.getNumericCellValue();

                String titulo =
                        tituloCell.toString();

                String duracao =
                        duracaoCell.toString();

                String status =
                        statusCell.toString();
                Aula aula =
                        new Aula(
                                numero,
                                titulo,
                                duracao,
                                status
                        );

                aulas.add(aula);
            }

            workbook.close();

        } catch (Exception e) {

            e.printStackTrace();

        }

        return aulas;
    }
}