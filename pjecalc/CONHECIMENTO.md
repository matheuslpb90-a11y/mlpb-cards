# Manual técnico: geração de cálculos PJe-Calc por IA

Tudo o que foi aprendido e validado ao fazer a IA produzir cálculos trabalhistas
**no próprio PJe-Calc Cidadão** (arquivo .PJC aceito pelo PJe + relatório PDF oficial).
Escrito para ser reaproveitado num produto (plataforma jurídica com IA) sem recomeçar.

Status: **validado em caso real** — o fluxo automatizado reproduziu ao centavo um
cálculo montado manualmente e foi comparado, campo a campo, com cálculos feitos pelo
advogado; todas as diferenças foram explicadas (seção 9).

---

## 1. Ideia central

Não reimplementar o motor de cálculo. **Usar o PJe-Calc oficial como motor**, rodando
em servidor (Linux, sem interface), e fazer a IA:
1. ler os documentos do processo (título, contracheques, fichas, cartões, tabelas);
2. transformar em dados estruturados (`caso.json`);
3. montar o .PJC a partir de um **modelo por tipo de ação**;
4. pedir ao PJe-Calc para regerar, liquidar, imprimir e exportar;
5. conferir o demonstrativo do PDF contra um cálculo paralelo próprio;
6. entregar .PJC + PDF + lista de premissas para o advogado revisar.

Vantagem: o resultado é o do sistema oficial (mesmas tabelas, arredondamentos,
regras de INSS/IR/FGTS/juros), e o .PJC sai liquidado e com hash válido.

## 2. O PJe-Calc por dentro

- Distribuído pelos TRTs como `pjecalc-X.Y.Z-instalador-x64.exe` (~270 MB). O .exe é um
  **ZIP autoextraível** (7z abre). Conteúdo: `bin/pjecalc.jar` (Main-Class
  `br.jus.trt8.pjecalcsa.container.Lancador`, compilado com JDK 8), `bin/lib/*.jar`
  (Tomcat 7.0.67 embarcado, H2 1.3.154), `tomcat/webapps/pjecalc` (aplicação JSF/RichFaces),
  `.dados/pjecalc.h2.db` (banco H2 local), `bin/jre` (Java de Windows) e `navegador/`.
- É um **servidor web local**: Tomcat em `127.0.0.1:9257`, app em
  `http://localhost:9257/pjecalc/`. Usuário automático `offline`, perfil CALCULISTA.
- `iniciarPjeCalc.bat` passa `-Duser.timezone=GMT-3 -Dfile.encoding=ISO-8859-1`,
  parâmetros `-Dseguranca.*` e `-splash:`. O lançador chama `SplashScreen` → exige
  display: em Linux usar **Xvfb** (`xvfb-run`) e o **JRE 8 completo**
  (`openjdk-8-jre`, não o headless — falta `libsplashscreen`). Uma exceção
  "no splash screen available" no log após o start é inofensiva.
- O banco `.dados/pjecalc.h2.db` guarda cálculos e tabelas. Não é necessário acessá-lo;
  tudo passa pela interface/arquivos (e o banco é protegido por senha).

### Tabelas auxiliares (.IDC)
- Índices de correção, juros, salário mínimo, INSS, IR, custas etc. mudam todo mês.
- Os TRTs publicam o arquivo `.IDC` (ZIP com um `.sql`). Importar em
  Tabelas → Atualização de Tabelas e Índices → aba **Via Arquivo** → Importar.
- A importação **apaga as tabelas regionais anteriores** (feriados, pisos) e grava as do
  TRT de origem. Índices nacionais são iguais em qualquer TRT.
- Instalação nova vem com tabelas da data do release → **sempre importar o .IDC do mês**.

## 3. Formato .PJC

- ZIP com **um** XML (`CALCULO_<n>_DATA_<ddmmaaaa>_HORA_<hhmmss>.PJC`), ISO-8859-1, raiz
  `<Calculo>`. Serialização estilo XStream/Hibernate.
- Datas: milissegundos epoch, meia-noite de Brasília (UTC-3).
- Referências: objeto aparece completo uma vez; depois `<X><internalRef>ID</internalRef></X>`
  (ID da entidade). `<externalRef>` aponta para tabelas do sistema (município, assunto CNJ).
- Seções principais: `gprec` e `dadosEstruturados` (resumo do resultado, usados pelo PJe),
  parâmetros soltos na raiz (`dataAdmissao`, `dataAjuizamento`, `dataInicioCalculo`,
  `dataTerminoCalculo`, `valorCargaHorariaPadrao`, `sabadoDiaUtil`, `regimeDoContrato`,
  `indicesAcumulados`, `versaoDoSistema`…), `processo/Processo` (identificador CNJ,
  reclamante, reclamado, advogados), `verbas/Set` (`Calculada` = principal,
  `Reflexo` = reflexas; cada uma com `formula` e `ocorrencias/List/OcorrenciaDeVerba`),
  `historicosSalariais/Set/HistoricoSalarial` (bases, com `OcorrenciaDoHistoricoSalarial`
  mensal), `listaDeFerias/Set/Ferias` (aquisitivo, concessivo, até 3 gozos, abono,
  situação GOZADAS/NAO_GOZADAS/…), `fgts/Fgts`, `inss/Inss`, `irpf/Irpf`,
  `parametrosDeAtualizacao/ParametrosDeAtualizacao`, `honorarios`, `custasJudiciais`,
  `apuracoesDeJuros`, `cartoesDePonto`, `faltas`, `pagamentos`…
- Campos de verba úteis: `caracteristica` (COMUM, DECIMO_TERCEIRO_SALARIO, FERIAS,
  AVISO_PREVIO), `ocorrenciaDePagamento` (MENSAL, DEZEMBRO, PERIODO_AQUISITIVO,
  DESLIGAMENTO), `excluirFeriasGozadas`, `gerarReflexo`/`gerarPrincipal` (DIFERENCA),
  `comportamentoDoReflexo` (VALOR_MENSAL), `periodoMediaReflexo`, incidências
  INSS/IRPF/FGTS, fórmula (`baseVerba`, `divisor` OUTRO_VALOR|CARGA_HORARIA,
  `multiplicador`, `quantidade` INFORMADA|AVOS, `valorPago`).
- Atualização (ADC 58 + Lei 14.905/2024) aparece como: `indiceTrabalhista=IPCAE`,
  `combinarOutroIndice` + `outroIndiceTrabalhista=SEM_CORRECAO` a partir do ajuizamento,
  `juros=TRD_SIMPLES` com `aplicarJurosFasePreJudicial`, combinação de juros
  (SELIC até 29/08/2024, Taxa Legal depois) em `listaDeCombinacaoDeJuros`.
- `hashLiquidacao`/`hashCodeLiquidacao`: o sistema controla alteração pós-liquidação.
  **O .PJC entregue ao PJe deve sair do próprio PJe-Calc, liquidado.**
- PJe recusa .PJC: não liquidado; sem CPF/CNPJ das partes (e advogado, se há honorários);
  arquivo descompactado (Windows às vezes extrai — recompactar).

## 4. Como o PJe-Calc recalcula (descoberto por teste)

- **Liquidar recalcula o *devido*** a partir do histórico salarial vigente.
- **O *pago*, os períodos de férias/aquisitivos e as ocorrências de 13º/férias ficam
  gravados nas ocorrências** e só mudam ao **Regerar** (Verbas → marcar todas →
  "Sobrescrever alterações realizadas nas ocorrências" → Regerar → confirmar "Ok").
- **Regerar apaga quantidades digitadas** por mês (ex.: horas extras) → aplicar as
  quantidades **depois** de regerar.
- Reflexos de aviso prévio/multa 477 com ocorrência DESLIGAMENTO dão erro se não há
  demissão: desmarcá-los ao regerar.
- FGTS: as ocorrências precisam começar em `periodoInicial`; se o modelo tem período
  anterior à admissão do novo cliente → erro "competência inicial do FGTS não pode ser
  anterior à admissão". Ajustar `periodoInicial` e cortar ocorrências.
- Proporcionalidade de férias gozadas na verba principal: base × (dias não gozados/30).
- Pendências "Erro" bloqueiam a liquidação; "Alerta" não (ex.: "parâmetro Quantidade
  alterado após a geração das ocorrências" é esperado quando há HE mês a mês).

## 5. Pipeline automatizado (implementado em `pjecalc/`)

```
documentos ──IA/OCR──► caso.json ──montar_pjc──► base.PJC
   ──PJe-Calc: importar + regerar + exportar──► regerado.PJC
   ──montar_pjc --patch (quantidades, verbas clonadas)──► final.PJC
   ──PJe-Calc: importar + liquidar(data) + imprimir + exportar──► PDF + .PJC liquidado
   ──conferência mês a mês contra planilha própria──► entrega + premissas
```

- `ferramentas/montar_pjc.py`: aplica partes, admissão, histórico, férias, FGTS;
  `--patch` aplica quantidades e clona verbas (renumerando `id`/`internalRef`).
- `ferramentas/anonimizar_modelo.py`: transforma um .PJC real em modelo sem dados
  pessoais (zera valores monetários, troca nomes/CPF).
- `automacao/*.js` (Playwright/Chromium): `idc.js`, `regen.js`, `liq.js`, `explore.js`.
- Mapa da interface (JSF): menus laterais `formulario:j_id38:<grupo>:j_id41:<i>:j_id46`
  (grupo 0 = Cálculo, 2 = Operações, 3 = Atualização, 4 = Tabelas). Importar: `input[type=file]`
  + botão "Confirmar". Liquidar: `formulario:dataDeLiquidacaoInputDate`,
  `formulario:liquidar`. Regerar: `formulario:tipoRegeracao:1` (sobrescrever),
  `formulario:regerarOcorrencias`, popup com botão "Ok". Imprimir: checkboxes
  `formulario:tipoDeRelatorio:N`, botão `formulario:imprimirConsolidado` (download PDF).
  Exportar: `formulario:exportar` (download .PJC). FGTS: `formulario:periodoInicial` etc.
- Datas no campo de liquidação: digitar caractere a caractere e sair com Tab
  (o `fill` às vezes não “pega” na máscara); conferir o valor antes de liquidar.

## 6. Extração de dados dos documentos

- PDFs de contracheque/ficha costumam ter texto (pdftotext -layout). Tabelas anexadas aos
  autos às vezes são imagem → OCR (`tesseract -l por --psm 6`, 200 dpi) é ruidoso para
  tabelas numéricas: **ler a imagem diretamente com o modelo multimodal** e validar por
  regra (ex.: progressão de 2,66% entre padrões).
- Sempre extrair: padrão/nível, salário-base, dias trabalhados, férias no mês/próximo
  mês, abono, horas extras 50%/100% (horas), adicional noturno, faltas, licenças,
  **diferenças salariais retroativas** (eventos "DIF. SALARIAL" etc.), data de pagamento.
- Retroativos: provar a regra dividindo o valor retroativo pela diferença de tabela
  (ex.: 3.457,55 = 5 × 691,51 → cinco meses).

## 7. Arquitetura sugerida para o produto

- **Serviço "pjecalc-worker"**: contêiner Linux com Java 8 + Xvfb + PJe-Calc extraído +
  Node/Playwright, expondo uma API interna:
  `POST /tabelas` (.IDC), `POST /calculos` (caso.json + tipo) → job; `GET /jobs/:id`
  (status, PDF, .PJC, divergências). Uma fila (jobs longos, 2–5 min cada).
  Instâncias isoladas por job ou por cliente (o banco H2 acumula cálculos; descartar
  ou limpar periodicamente). O PJe-Calc é monousuário: **uma instância = um job por vez**.
- **Camada de IA**: classificação do tipo de ação → extração estruturada dos documentos
  (schema por tipo) → leitura do título (sentença/acórdão) → `caso.json` + lista de
  premissas e ambiguidades → revisão humana obrigatória antes de liquidar.
- **Biblioteca de modelos** (.PJC anonimizados por tipo de ação: rescisórias, HE com
  cartão de ponto, diferenças salariais/PCCS, equiparação, adicional de insalubridade…).
  Cada novo tipo: montar uma vez na interface, exportar, anonimizar, validar.
- **Validação automática**: recalcular em paralelo (Python, Decimal, arredondamento linha
  a linha, índice acumulado do mês) e comparar com o demonstrativo do PDF; bloquear
  entrega se houver diferença não explicada.
- **Tabelas**: rotina mensal para receber o .IDC (os sites dos TRTs bloqueiam IPs de
  nuvem estrangeira — baixar de IP brasileiro ou receber do usuário).
- **Privacidade/LGPD**: documentos e cálculos de clientes em storage privado e criptografado;
  modelos e código sem dados pessoais; logs sem CPF.
- **Licença**: o PJe-Calc é distribuído gratuitamente pela JT, mas verificar os termos
  antes de oferecê-lo como serviço comercial (redistribuição/execução em servidor).

## 8. Caso validado: execuções contra o CONFEA (piso DIEESE)

Título: ACC 0001378-36.2023.5.10.0016 (16ª VT/DF; acórdão TRT10 e ED): padrão 01 ≥
salário mínimo necessário DIEESE de fevereiro; interstício 2,66%; diferenças desde
02/2019 (prescrição nos ED); reflexos em 13º, férias + 1/3, abono, FGTS, HE e adicional
noturno pagos; sem DSR; honorários 10%; ADC 58; IR sem juros; INSS Súm. 368.
Detalhes, scripts e tabelas: `README.md` (seção 5) e pasta `confea/`.

## 9. Lições da validação contra cálculos do advogado

Comparação campo a campo (mesmo cliente, mesma data de liquidação): total do advogado
3% maior. Causas, todas identificadas:
1. **Salário pago sem retroativos** (advogado usou o contracheque do mês; o empregador
   pagou reajustes depois como "DIF. SALARIAL") → infla a diferença (+R$ 30,8 mil nominal).
2. **Padrão impresso × padrão efetivo** (contracheque mostrava 1 nível abaixo do pago)
   → advogado com devido menor (−R$ 17,5 mil).
3. **Período**: advogado incluiu o último mês com contracheque (correto) — a IA parou no
   último mês da tabela DIEESE; o piso é anual (fev), então repetir o valor está certo.
4. **Modelo reaproveitado sem trocar a admissão** (admissão e férias do cliente anterior)
   → checklist obrigatório: admissão, férias, período do FGTS.
5. Verba omitida (adicional noturno) — pequeno valor.
Onde o critério era o mesmo (HE, correção, juros, INSS, IR, honorários, custas), os
números bateram exatamente.

## 10. O que não funcionou / limitações

- Sites dos TRTs/CSJT (manuais, instaladores, .IDC) respondem 403/503 a IPs de nuvem.
- Gerar .PJC “do zero” sem passar pela liquidação do sistema: não aceito pelo PJe.
- Editar .PJC já liquidado: invalida o controle de hash.
- Acesso direto ao banco H2: protegido por senha; desnecessário.
- OCR de tabelas numéricas em imagem: pouco confiável sem validação.
- Ambiente de nuvem efêmero: reinstalação automática por script (setup/) e .IDC a cada sessão.
