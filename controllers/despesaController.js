const path = require('path');
const fs = require('fs');
const DespesaModel = require('../models/despesa');
const ParceriaModel = require('../models/parceria');
const AuditoriaModel = require('../models/auditoria');

/**
 * Controlador de Execução Financeira e Lançamento de Despesas (Portal da OSC)
 */
const despesaController = {

  /**
   * 1. Dashboard principal da OSC (resumo das parcelas)
   */
  async dashboardOSC(req, res) {
    try {
      const oscId = req.session?.usuario?.osc_id || 1;
      const prestacoes = await ParceriaModel.listarPrestacoesPorOSC(oscId);

      return res.render('osc/dashboard', {
        usuario: req.session?.usuario || { nome: 'Coordenadora OSC', perfil: 'OSC' },
        prestacoes
      });
    } catch (error) {
      console.error('[despesaController.dashboardOSC] Erro:', error);
      return res.status(500).send('Erro ao carregar o dashboard da OSC.');
    }
  },

  /**
   * 2. Exibe a tela de Lançamento de Despesa e Comprovantes (com múltiplos Anexos 3 empilhados)
   */
  async exibirFormularioDespesa(req, res) {
    try {
      const { prestacaoId } = req.params;
      const { itemId, novo } = req.query;

      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      if (!prestacao) {
        return res.status(404).render('partials/erro', {
          mensagem: 'Prestação de contas não encontrada.'
        });
      }

      const rubricas = await ParceriaModel.listarRubricasComSaldos(prestacao.parceria_id);
      const itensBase = await DespesaModel.listarPorPrestacao(prestacaoId);
      const resumoParcela = despesaController._calcularResumoParcela(prestacao, itensBase);

      // Carrega detalhes e anexos de cada item já salvo para exibir empilhados na tela
      const itensCompletos = [];
      for (const it of itensBase) {
        const detalhe = await DespesaModel.buscarDetalhesCompletos(it.id);
        const listaAnexos = detalhe?.anexos ? [...detalhe.anexos] : [];

        const metasExtrasItem = [
          path.join(__dirname, '..', 'uploads', 'anexos-plano-tr', `item_${it.id}_anexo3.json`),
          path.join(__dirname, '..', 'uploads', 'extratos', `item_${it.id}_extrato.json`),
          path.join(__dirname, '..', 'uploads', 'extratos', `item_${it.id}_conciliacao.json`),
          path.join(__dirname, '..', 'uploads', 'anexos-plano-tr', `item_${it.id}_relacao_bens.json`),
          path.join(__dirname, '..', 'uploads', 'comprovantes', `item_${it.id}_iss.json`),
          path.join(__dirname, '..', 'uploads', 'certidoes', `item_${it.id}_situacao_cadastral.json`)
        ];

        for (const metaPath of metasExtrasItem) {
          if (fs.existsSync(metaPath)) {
            try {
              const dadosExtra = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
              listaAnexos.push(dadosExtra);
            } catch (_) {}
          }
        }

        itensCompletos.push({ ...(detalhe || it), anexos: listaAnexos });
      }

      let despesaAtual = null;
      let mensagensDiligencia = [];

      if (itemId) {
        despesaAtual = itensCompletos.find((i) => String(i.id) === String(itemId)) || null;
        mensagensDiligencia = await AuditoriaModel.listarMensagensItem(itemId);
      }

      // Busca metadados do Anexo 2 enviado em arquivo (caso exista)
      const metaAnexo2Path = path.join(__dirname, '..', 'uploads', 'anexos-plano-tr', `prestacao_${prestacaoId}_anexo2.json`);
      let anexo2Arquivo = null;
      if (fs.existsSync(metaAnexo2Path)) {
        try {
          anexo2Arquivo = JSON.parse(fs.readFileSync(metaAnexo2Path, 'utf-8'));
        } catch (_) {}
      }

      // Busca dados estruturados salvos do Anexo 1 (caso existam)
      const metaAnexo1Path = path.join(__dirname, '..', 'uploads', 'anexos-plano-tr', `prestacao_${prestacaoId}_anexo1.json`);
      let anexo1Dados = despesaController._criarEstruturaPadraoAnexo1(prestacao);
      if (fs.existsSync(metaAnexo1Path)) {
        try {
          const salvo = JSON.parse(fs.readFileSync(metaAnexo1Path, 'utf-8'));
          anexo1Dados = {
            ...anexo1Dados,
            ...salvo,
            proponente: { ...anexo1Dados.proponente, ...(salvo.proponente || {}) },
            executora: { ...anexo1Dados.executora, ...(salvo.executora || {}) },
            orcamento: { ...anexo1Dados.orcamento, ...(salvo.orcamento || {}) },
            cronogramaExecucao: Array.isArray(salvo.cronogramaExecucao) ? salvo.cronogramaExecucao : anexo1Dados.cronogramaExecucao,
            desembolsoConcedente: Array.isArray(salvo.desembolsoConcedente) ? salvo.desembolsoConcedente : anexo1Dados.desembolsoConcedente,
            desembolsoContrapartida: Array.isArray(salvo.desembolsoContrapartida) ? salvo.desembolsoContrapartida : anexo1Dados.desembolsoContrapartida,
            detalhamentoDespesas: Array.isArray(salvo.detalhamentoDespesas) ? salvo.detalhamentoDespesas : anexo1Dados.detalhamentoDespesas
          };
        } catch (_) {}
      }

      return res.render('osc/lancar-despesa', {
        usuario: req.session?.usuario || { nome: 'Coordenadora OSC', perfil: 'OSC' },
        prestacao,
        rubricas,
        itensLancados: itensCompletos,
        resumoParcela,
        despesaAtual,
        anexo2Arquivo,
        anexo1Dados,
        exibirNovoFormulario: novo === '1' || itensCompletos.length === 0,
        mensagensDiligencia
      });
    } catch (error) {
      console.error('[despesaController.exibirFormularioDespesa] Erro:', error);
      return res.status(500).send('Erro ao carregar formulário de lançamento de despesa.');
    }
  },

  /**
   * 2B. Salva ou atualiza os dados estruturados do Anexo 1 editável
   */
  async salvarAnexo1Prestacao(req, res) {
    try {
      const { prestacaoId } = req.params;
      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);

      if (!prestacao) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Prestação de contas não encontrada.'
        });
      }

      if (prestacao.status === 'EM_ANALISE_NATEC' || prestacao.status === 'APROVADO_CEG') {
        return res.status(403).json({
          sucesso: false,
          mensagem: 'Esta prestação está em análise técnica e não pode ser alterada no momento.'
        });
      }

      const payload = req.body || {};
      const proponente = payload.proponente || {};
      const executora = payload.executora || {};
      const orcInput = payload.orcamento || {};

      // 3.1 Concedente
      const concedenteCorrente = _parseMoeda(orcInput.concedente_corrente);
      const concedenteCapital = _parseMoeda(orcInput.concedente_capital);
      const concedenteTotal = Number((concedenteCorrente + concedenteCapital).toFixed(2));

      // 3.2 Proponente (opcional)
      const proponenteFinanceiroC1 = _parseMoeda(orcInput.proponente_financeiro_c1);
      const proponenteBensC2 = _parseMoeda(orcInput.proponente_bens_c2);
      const proponenteTotal = Number((proponenteFinanceiroC1 + proponenteBensC2).toFixed(2));

      // 3.3 Valor Total do Projeto
      const valorTotalProjeto = Number((concedenteTotal + proponenteTotal).toFixed(2));

      // 4.1 Cronograma de Execução (lista dinâmica)
      const cronogramaExecucao = Array.isArray(payload.cronogramaExecucao)
        ? payload.cronogramaExecucao.map((item, idx) => ({
            id: item.id || idx + 1,
            meta: String(item.meta || '').trim(),
            etapa_fase: String(item.etapa_fase || '').trim(),
            descricao: String(item.descricao || '').trim(),
            unidade: String(item.unidade || '').trim(),
            quantidade: _parseMoeda(item.quantidade),
            inicio: String(item.inicio || '').trim(),
            termino: String(item.termino || '').trim()
          }))
        : [];

      // 4.2 Cronograma de Desembolso do Concedente (lista dinâmica por meta/despesa)
      const desembolsoConcedente = _normalizarLinhasDesembolso(payload.desembolsoConcedente);

      // 4.3 Cronograma de Desembolso da Contrapartida (lista dinâmica)
      const desembolsoContrapartida = _normalizarLinhasDesembolso(payload.desembolsoContrapartida);

      // 5. Detalhamento das Despesas (lista dinâmica)
      let totalDespesasCorrentes = 0;
      let totalDespesasCapital = 0;

      const detalhamentoDespesas = Array.isArray(payload.detalhamentoDespesas)
        ? payload.detalhamentoDespesas.map((item, idx) => {
            const tipo = String(item.tipo || 'CORRENTE').toUpperCase() === 'CAPITAL' ? 'CAPITAL' : 'CORRENTE';
            const quantidade = _parseMoeda(item.quantidade);
            const valorConcedente = _parseMoeda(item.valor_concedente);
            const valorProponente = _parseMoeda(item.valor_proponente);
            const totalItem = item.valor_total !== undefined && item.valor_total !== null && String(item.valor_total).trim() !== ''
              ? _parseMoeda(item.valor_total)
              : Number((valorConcedente + valorProponente).toFixed(2));

            if (tipo === 'CAPITAL') {
              totalDespesasCapital = Number((totalDespesasCapital + totalItem).toFixed(2));
            } else {
              totalDespesasCorrentes = Number((totalDespesasCorrentes + totalItem).toFixed(2));
            }

            return {
              id: item.id || idx + 1,
              codigo: String(item.codigo || '00000.00.00').trim(),
              especificacao: String(item.especificacao || '').trim(),
              tipo,
              unidade: String(item.unidade || '').trim(),
              quantidade,
              valor_total: totalItem,
              valor_concedente: valorConcedente,
              valor_proponente: valorProponente
            };
          })
        : [];

      const totalGeralDetalhamento = Number((totalDespesasCorrentes + totalDespesasCapital).toFixed(2));

      const dadosConsolidados = {
        atualizado_em: new Date().toISOString(),
        proponente: {
          orgao_entidade: String(proponente.orgao_entidade || '').trim(),
          cnpj: String(proponente.cnpj || '').trim(),
          endereco: String(proponente.endereco || '').trim(),
          cidade: String(proponente.cidade || '').trim(),
          uf: String(proponente.uf || 'CE').trim().toUpperCase(),
          cep: String(proponente.cep || '').trim(),
          telefone: String(proponente.telefone || '').trim(),
          email: String(proponente.email || '').trim(),
          responsavel_nome: String(proponente.responsavel_nome || '').trim(),
          responsavel_cpf: String(proponente.responsavel_cpf || '').trim(),
          responsavel_ci_orgao: String(proponente.responsavel_ci_orgao || '').trim(),
          responsavel_cargo: String(proponente.responsavel_cargo || '').trim(),
          responsavel_funcao: String(proponente.responsavel_funcao || '').trim(),
          responsavel_matricula: String(proponente.responsavel_matricula || '').trim(),
          responsavel_endereco: String(proponente.responsavel_endereco || '').trim(),
          responsavel_cep: String(proponente.responsavel_cep || '').trim(),
          coordenador_nome: String(proponente.coordenador_nome || '').trim(),
          coordenador_cpf: String(proponente.coordenador_cpf || '').trim(),
          coordenador_email: String(proponente.coordenador_email || '').trim(),
          coordenador_fone: String(proponente.coordenador_fone || '').trim(),
          data_preenchimento: String(proponente.data_preenchimento || '').trim()
        },
        executora: {
          aplicavel: mentionsBoolean(executora.aplicavel),
          entidade_executora: String(executora.entidade_executora || '').trim(),
          cnpj: String(executora.cnpj || '').trim(),
          fone_fax: String(executora.fone_fax || '').trim(),
          representante_legal: String(executora.representante_legal || '').trim(),
          cpf: String(executora.cpf || '').trim(),
          cargo: String(executora.cargo || '').trim(),
          funcao: String(executora.funcao || '').trim(),
          endereco_residencial: String(executora.endereco_residencial || '').trim(),
          cep: String(executora.cep || '').trim(),
          fone_residencial: String(executora.fone_residencial || '').trim(),
          email: String(executora.email || '').trim(),
          natureza_esfera: Array.isArray(executora.natureza_esfera)
            ? executora.natureza_esfera.map((v) => String(v).trim()).filter(Boolean)
            : [],
          natureza_participacao: String(executora.natureza_participacao || '').trim(),
          outras_fontes: String(executora.outras_fontes || '').trim()
        },
        orcamento: {
          concedente_corrente: concedenteCorrente,
          concedente_capital: concedenteCapital,
          concedente_total: concedenteTotal,
          proponente_financeiro_c1: proponenteFinanceiroC1,
          proponente_bens_c2: proponenteBensC2,
          proponente_total: proponenteTotal,
          valor_total_projeto: valorTotalProjeto
        },
        cronogramaExecucao,
        desembolsoConcedente,
        desembolsoContrapartida,
        detalhamentoDespesas,
        totaisDetalhamento: {
          total_despesas_correntes: totalDespesasCorrentes,
          total_despesas_capital: totalDespesasCapital,
          total_geral_projeto: totalGeralDetalhamento
        }
      };

      const pastaMeta = path.join(__dirname, '..', 'uploads', 'anexos-plano-tr');
      fs.mkdirSync(pastaMeta, { recursive: true });
      const metaPath = path.join(pastaMeta, `prestacao_${prestacaoId}_anexo1.json`);
      fs.writeFileSync(metaPath, JSON.stringify(dadosConsolidados, null, 2), 'utf-8');

      return res.json({
        sucesso: true,
        mensagem: 'Dados do Anexo 1 salvos com sucesso!',
        anexo1Dados: dadosConsolidados
      });
    } catch (error) {
      console.error('[despesaController.salvarAnexo1Prestacao] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro interno ao salvar os dados do Anexo 1.'
      });
    }
  },

  /**
   * 3. Salva ou atualiza os dados principais da despesa (Formulário tradicional ou Folha Anexo 3)
   */
  async salvarDadosDespesa(req, res) {
    try {
      const { prestacaoId } = req.params;
      const {
        item_id,
        rubrica_id,
        categoria_manual,
        credor_nome,
        credor_cpf_cnpj,
        fornecedor_mei,
        tipo_documento,
        numero_documento,
        data_emissao,
        forma_pagamento,
        data_pagamento,
        quantidade_executada,
        valor_bruto,
        valor_iss_retido,
        valor_inss_retido,
        valor_ir_retido,
        menciona_termo_fomento,
        descricao_detalhada
      } = req.body;

      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      if (prestacao.status === 'EM_ANALISE_NATEC' || prestacao.status === 'APROVADO_CEG') {
        return res.status(403).json({
          sucesso: false,
          mensagem: 'Esta prestação está em análise técnica e não pode ser alterada no momento.'
        });
      }

      const hojeIso = new Date().toISOString().split('T')[0];
      const dataPgtoFinal = data_pagamento || prestacao.data_repasse || hojeIso;
      const dataEmissaoFinal = data_emissao || dataPgtoFinal;

      if (prestacao.data_repasse && data_pagamento && new Date(data_pagamento) < new Date(prestacao.data_repasse)) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'A data de pagamento não pode ser anterior à data de crédito da parcela na conta do projeto.'
        });
      }

      const bruto = parseFloat(valor_bruto || 0);
      const isMei = fornecedor_mei === 'true' || fornecedor_mei === true || fornecedor_mei === '1';

      const iss = isMei ? 0 : parseFloat(valor_iss_retido || 0);
      const inss = isMei ? 0 : parseFloat(valor_inss_retido || 0);
      const ir = isMei ? 0 : parseFloat(valor_ir_retido || 0);
      const totalRetencoes = Number((iss + inss + ir).toFixed(2));
      const valorLiquido = Number((bruto - totalRetencoes).toFixed(2));

      if (valorLiquido <= 0) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe o valor em Recursos FDID (item 1.1.2) maior que zero antes de salvar.'
        });
      }

      if (rubrica_id && categoria_manual !== 'IMPOSTO_RETIDO') {
        const rubrica = await ParceriaModel.buscarRubricaPorId(rubrica_id);
        if (rubrica) {
          const saldoDisponivel = Number(rubrica.saldo_financeiro || 0);
          if (bruto > saldoDisponivel + 0.01) {
            return res.status(400).json({
              sucesso: false,
              mensagem: `O valor bruto (R$ ${bruto.toFixed(2)}) ultrapassa o saldo disponível da rubrica (R$ ${saldoDisponivel.toFixed(2)}).`
            });
          }
        }
      }

      const dadosSalvar = {
        prestacao_id: prestacaoId,
        rubrica_id: rubrica_id || null,
        categoria_manual: categoria_manual || 'EQUIPAMENTO',
        credor_nome: (credor_nome || 'A definir (Termo de Referência)').trim(),
        credor_cpf_cnpj: (credor_cpf_cnpj || '00000000000000').replace(/\D/g, ''),
        fornecedor_mei: isMei ? 1 : 0,
        tipo_documento: tipo_documento || 'NF',
        numero_documento: (numero_documento || 'TR-ANEXO-3').trim(),
        data_emissao: dataEmissaoFinal,
        forma_pagamento: forma_pagamento || 'OB',
        data_pagamento: dataPgtoFinal,
        quantidade_executada: parseFloat(quantidade_executada || 1),
        valor_bruto: bruto,
        valor_iss_retido: iss,
        valor_inss_retido: inss,
        valor_ir_retido: ir,
        valor_pago: valorLiquido,
        menciona_termo_fomento: mentionsBoolean(menciona_termo_fomento) ? 1 : 0,
        descricao_detalhada: descricao_detalhada ? descricao_detalhada.trim() : null
      };

      let idSalvo = item_id;
      if (item_id) {
        await DespesaModel.atualizar(item_id, dadosSalvar);
      } else {
        idSalvo = await DespesaModel.criar(dadosSalvar);
      }

      return res.json({
        sucesso: true,
        mensagem: 'Termo de Referência (Anexo 3) salvo com sucesso!',
        itemId: idSalvo,
        calculo: {
          valor_bruto: bruto,
          total_retencoes: totalRetencoes,
          valor_liquido: valorLiquido
        }
      });
    } catch (error) {
      console.error('[despesaController.salvarDadosDespesa] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro interno ao salvar os dados do Termo de Referência.'
      });
    }
  },

  /**
   * 4. Upload individual para cada gaveta obrigatória
   */
  async uploadAnexoDespesa(req, res) {
    try {
      const { itemId } = req.params;
      const {
        tipo_anexo,
        fornecedor_cotacao,
        valor_cotacao,
        data_validade_certidao
      } = req.body;

      if (!req.file) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Nenhum arquivo foi selecionado para envio.'
        });
      }

      const tiposJsonItem = {
        anexo_3: {
          subpasta: 'anexos-plano-tr',
          arquivoMeta: `item_${itemId}_anexo3.json`,
          mensagem: 'Termo de Referência (Anexo 3) anexado com sucesso!'
        },
        extrato_conta_corrente: {
          subpasta: 'extratos',
          arquivoMeta: `item_${itemId}_extrato.json`,
          mensagem: 'Extrato de Conta Corrente anexado com sucesso!'
        },
        conciliacao_bancaria: {
          subpasta: 'extratos',
          arquivoMeta: `item_${itemId}_conciliacao.json`,
          mensagem: 'Conciliação Bancária anexada com sucesso!'
        },
        relacao_bens: {
          subpasta: 'anexos-plano-tr',
          arquivoMeta: `item_${itemId}_relacao_bens.json`,
          mensagem: 'Relação de Bens Adquiridos, Produzidos ou Construídos anexada com sucesso!'
        },
        iss_comprovante: {
          subpasta: 'comprovantes',
          arquivoMeta: `item_${itemId}_iss.json`,
          mensagem: 'Comprovante de ISS anexado com sucesso!'
        },
        comprovante_inscricao_cadastral: {
          subpasta: 'certidoes',
          arquivoMeta: `item_${itemId}_situacao_cadastral.json`,
          mensagem: 'Comprovante de Inscrição e de Situação Cadastral anexado com sucesso!'
        }
      };

      if (tiposJsonItem[tipo_anexo]) {
        const cfg = tiposJsonItem[tipo_anexo];
        const pastaMeta = path.join(__dirname, '..', 'uploads', cfg.subpasta);
        fs.mkdirSync(pastaMeta, { recursive: true });
        const metaPath = path.join(pastaMeta, cfg.arquivoMeta);

        if (fs.existsSync(metaPath)) {
          try {
            const anterior = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
            const arqAnt = path.join(__dirname, '..', anterior.caminho_arquivo.replace(/^\/+/, ''));
            if (fs.existsSync(arqAnt)) fs.unlinkSync(arqAnt);
          } catch (_) {}
        }

        const dadosAnexoJson = {
          tipo_anexo,
          nome_original: req.file.originalname,
          caminho_arquivo: '/' + req.file.path.replace(/\\/g, '/').replace(/^.*?(uploads\/)/, '$1'),
          data_envio: new Date().toISOString()
        };

        fs.writeFileSync(metaPath, JSON.stringify(dadosAnexoJson, null, 2), 'utf-8');

        return res.json({
          sucesso: true,
          mensagem: cfg.mensagem,
          anexo: dadosAnexoJson
        });
      }

      const item = await DespesaModel.buscarDetalhesCompletos(itemId);
      if (!item) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Despesa não encontrada. Salve os dados da despesa antes de anexar arquivos.'
        });
      }

      const tiposCertidao = [
        'certidao_federal',
        'certidao_estadual',
        'certidao_municipal',
        'certidao_fgts',
        'certidao_cndt'
      ];

      if (tiposCertidao.includes(tipo_anexo)) {
        if (!data_validade_certidao) {
          return res.status(400).json({
            sucesso: false,
            mensagem: 'Informe a data de validade impressa na certidão.'
          });
        }

        if (new Date(data_validade_certidao) < new Date(item.data_pagamento)) {
          return res.status(400).json({
            sucesso: false,
            mensagem: `Certidão vencida na data do pagamento (${item.data_pagamento}). Anexe uma certidão válida.`
          });
        }
      }

      const anexoSalvo = await DespesaModel.salvarAnexo({
        despesa_id: itemId,
        tipo_anexo,
        nome_original: req.file.originalname,
        caminho_arquivo: req.file.path.replace(/\\/g, '/'),
        fornecedor_cotacao: fornecedor_cotacao || null,
        valor_cotacao: valor_cotacao ? parseFloat(valor_cotacao) : null,
        data_validade: data_validade_certidao || null
      });

      let analiseCotacoes = null;
      if (['cotacao_1', 'cotacao_2', 'cotacao_3'].includes(tipo_anexo)) {
        analiseCotacoes = await despesaController._avaliarCotacoes(itemId, item.valor_bruto);
      }

      const statusChecklist = await DespesaModel.recalcularStatusDossie(itemId);

      return res.json({
        sucesso: true,
        mensagem: 'Documento anexado com sucesso.',
        anexo: anexoSalvo,
        analiseCotacoes,
        statusChecklist
      });
    } catch (error) {
      console.error('[despesaController.uploadAnexoDespesa] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao processar upload do documento.'
      });
    }
  },

  /**
   * 4B. Upload direto do arquivo do Plano de Trabalho (Anexo 2) da Prestação
   */
  async uploadAnexo2Prestacao(req, res) {
    try {
      const { prestacaoId } = req.params;
      if (!req.file) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Selecione o arquivo do Plano de Trabalho (Anexo 2).'
        });
      }

      const pastaMeta = path.join(__dirname, '..', 'uploads', 'anexos-plano-tr');
      fs.mkdirSync(pastaMeta, { recursive: true });
      const metaPath = path.join(pastaMeta, `prestacao_${prestacaoId}_anexo2.json`);

      const dadosAnexo2 = {
        nome_original: req.file.originalname,
        caminho_arquivo: '/' + req.file.path.replace(/\\/g, '/').replace(/^.*?(uploads\/)/, '$1'),
        data_envio: new Date().toISOString()
      };

      fs.writeFileSync(metaPath, JSON.stringify(dadosAnexo2, null, 2), 'utf-8');

      return res.json({
        sucesso: true,
        mensagem: 'Plano de Trabalho (Anexo 2) anexado com sucesso!',
        anexo2: dadosAnexo2
      });
    } catch (error) {
      console.error('[despesaController.uploadAnexo2Prestacao] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao anexar o Plano de Trabalho (Anexo 2).'
      });
    }
  },

  /**
   * 5. Exclui uma despesa em rascunho e seus respectivos arquivos físicos
   */
  async excluirDespesa(req, res) {
    try {
      const { itemId } = req.params;
      const item = await DespesaModel.buscarDetalhesCompletos(itemId);

      if (!item) {
        return res.status(404).json({ sucesso: false, mensagem: 'Despesa não encontrada.' });
      }

      if (item.anexos && item.anexos.length > 0) {
        for (const anexo of item.anexos) {
          if (anexo.caminho_arquivo) {
            const caminhoRelativo = anexo.caminho_arquivo.replace(/^\/+/, '');
            const caminhoCompleto = path.isAbsolute(anexo.caminho_arquivo) && fs.existsSync(anexo.caminho_arquivo)
              ? anexo.caminho_arquivo
              : path.join(__dirname, '..', caminhoRelativo);
            if (fs.existsSync(caminhoCompleto)) {
              fs.unlinkSync(caminhoCompleto);
            }
          }
        }
      }

      const metasExtras = [
        path.join(__dirname, '..', 'uploads', 'anexos-plano-tr', `item_${itemId}_anexo3.json`),
        path.join(__dirname, '..', 'uploads', 'extratos', `item_${itemId}_extrato.json`),
        path.join(__dirname, '..', 'uploads', 'extratos', `item_${itemId}_conciliacao.json`),
        path.join(__dirname, '..', 'uploads', 'anexos-plano-tr', `item_${itemId}_relacao_bens.json`),
        path.join(__dirname, '..', 'uploads', 'comprovantes', `item_${itemId}_iss.json`),
        path.join(__dirname, '..', 'uploads', 'certidoes', `item_${itemId}_situacao_cadastral.json`)
      ];

      for (const metaFile of metasExtras) {
        if (fs.existsSync(metaFile)) {
          try {
            const dados = JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
            const caminhoFisico = path.join(__dirname, '..', dados.caminho_arquivo.replace(/^\/+/, ''));
            if (fs.existsSync(caminhoFisico)) fs.unlinkSync(caminhoFisico);
            fs.unlinkSync(metaFile);
          } catch (_) {}
        }
      }

      await DespesaModel.excluir(itemId);

      return res.json({
        sucesso: true,
        mensagem: 'Despesa removida com sucesso.'
      });
    } catch (error) {
      console.error('[despesaController.excluirDespesa] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao excluir a despesa.'
      });
    }
  },

  /**
   * 6. Tela de Resumo e Envio Final (Checklist automático antes de submeter ao FDID/MPCE)
   */
  async exibirResumoEnvio(req, res) {
    try {
      const { prestacaoId } = req.params;
      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);
      const resumoParcela = despesaController._calcularResumoParcela(prestacao, itensLancados);

      const pendencias = despesaController._auditarPendenciasPreEnvio(itensLancados);

      return res.render('osc/resumo-envio', {
        usuario: req.session?.usuario || { nome: 'Coordenadora OSC', perfil: 'OSC' },
        prestacao,
        itensLancados,
        resumoParcela,
        pendencias,
        prontoParaEnvio: pendencias.length === 0
      });
    } catch (error) {
      console.error('[despesaController.exibirResumoEnvio] Erro:', error);
      return res.status(500).send('Erro ao carregar resumo para envio.');
    }
  },

  /**
   * 7. Submete oficialmente a Prestação de Contas para análise do NATEC/FDID
   */
  async enviarPrestacaoFDID(req, res) {
    try {
      const { prestacaoId } = req.params;
      const usuarioId = req.session?.usuario?.id || 1;

      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);
      const pendencias = despesaController._auditarPendenciasPreEnvio(itensLancados);

      if (pendencias.length > 0) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Não é possível enviar a prestação de contas enquanto houver pendências obrigatórias.',
          pendencias
        });
      }

      await AuditoriaModel.tramitarPrestacao({
        prestacaoId,
        novoStatus: 'EM_ANALISE_NATEC',
        unidadeDestino: 'NATEC/MPCE',
        responsavelId: usuarioId,
        motivo: 'Prestação de contas submetida formalmente pela OSC para análise técnica.'
      });

      return res.json({
        sucesso: true,
        mensagem: 'Prestação de contas enviada com sucesso ao FDID/MPCE!'
      });
    } catch (error) {
      console.error('[despesaController.enviarPrestacaoFDID] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro interno ao enviar prestação de contas.'
      });
    }
  },

  /**
   * MÉTODO AUXILIAR: Estrutura inicial limpa do Anexo 1
   */
  _criarEstruturaPadraoAnexo1(prestacao) {
    return {
      atualizado_em: null,
      proponente: {
        orgao_entidade: prestacao?.osc_nome || '',
        cnpj: prestacao?.osc_cnpj || '',
        endereco: '',
        cidade: '',
        uf: 'CE',
        cep: '',
        telefone: '',
        email: '',
        responsavel_nome: '',
        responsavel_cpf: '',
        responsavel_ci_orgao: '',
        responsavel_cargo: '',
        responsavel_funcao: '',
        responsavel_matricula: '',
        responsavel_endereco: '',
        responsavel_cep: '',
        coordenador_nome: '',
        coordenador_cpf: '',
        coordenador_email: '',
        coordenador_fone: '',
        data_preenchimento: new Date().toISOString().split('T')[0]
      },
      executora: {
        aplicavel: false,
        entidade_executora: '',
        cnpj: '',
        fone_fax: '',
        representante_legal: '',
        cpf: '',
        cargo: '',
        funcao: '',
        endereco_residencial: '',
        cep: '',
        fone_residencial: '',
        email: '',
        natureza_esfera: [],
        natureza_participacao: '',
        outras_fontes: ''
      },
      orcamento: {
        concedente_corrente: 0,
        concedente_capital: 0,
        concedente_total: 0,
        proponente_financeiro_c1: 0,
        proponente_bens_c2: 0,
        proponente_total: 0,
        valor_total_projeto: 0
      },
      cronogramaExecucao: [],
      desembolsoConcedente: [],
      desembolsoContrapartida: [],
      detalhamentoDespesas: [],
      totaisDetalhamento: {
        total_despesas_correntes: 0,
        total_despesas_capital: 0,
        total_geral_projeto: 0
      }
    };
  },

  /**
   * MÉTODO AUXILIAR: Avalia as 3 cotações anexadas e verifica o menor preço
   */
  async _avaliarCotacoes(itemId, valorNotaFiscal) {
    const anexos = await DespesaModel.listarAnexosPorItem(itemId);
    const cotacoes = anexos.filter((a) =>
      ['cotacao_1', 'cotacao_2', 'cotacao_3'].includes(a.tipo_anexo)
    );

    const valores = cotacoes
      .map((c) => Number(c.valor_cotacao || 0))
      .filter((v) => v > 0);

    const menorPreco = valores.length > 0 ? Math.min(...valores) : null;
    const mediaPrecos = valores.length > 0
      ? Number((valores.reduce((acc, v) => acc + v, 0) / valores.length).toFixed(2))
      : null;

    const venceuMenorPreco = menorPreco !== null
      ? Number(valorNotaFiscal) <= menorPreco + 0.01
      : true;

    return {
      totalAnexadas: cotacoes.length,
      completa: cotacoes.length >= 3,
      menorPreco,
      mediaPrecos,
      venceuMenorPreco
    };
  },

  /**
   * MÉTODO AUXILIAR: Calcula totais e saldos da parcela
   */
  _calcularResumoParcela(prestacao, itensLancados) {
    const valorRepassado = Number(prestacao.valor_repassado || 0);
    let totalExecutado = 0;
    let totalCapital = 0;
    let totalCorrente = 0;

    for (const item of itensLancados) {
      if (item.tipo_lancamento === 'TARIFA_ESTORNADA') continue;
      const valor = Number(item.valor_pago || 0);
      totalExecutado += valor;

      if (item.natureza_despesa === 'CAPITAL') totalCapital += valor;
      if (item.natureza_despesa === 'CORRENTE') totalCorrente += valor;
    }

    const saldoRemanescente = Number((valorRepassado - totalExecutado).toFixed(2));
    const percentualExecutado = valorRepassado > 0
      ? ((totalExecutado / valorRepassado) * 100).toFixed(2)
      : '0.00';

    return {
      valorRepassado,
      totalExecutado,
      totalCapital,
      totalCorrente,
      saldoRemanescente,
      percentualExecutado
    };
  },

  /**
   * MÉTODO AUXILIAR: Trava pré-envio dos documentos das despesas
   */
  _auditarPendenciasPreEnvio(itensLancados) {
    const pendencias = [];

    if (!itensLancados || itensLancados.length === 0) {
      pendencias.push('Nenhuma despesa foi lançada nesta parcela.');
      return pendencias;
    }

    for (const item of itensLancados) {
      if (item.tipo_lancamento === 'IMPOSTO_RETIDO' || item.tipo_lancamento === 'TARIFA_ESTORNADA') {
        continue;
      }

      if (Number(item.qtd_cotacoes || 0) < 3 && !item.dispensa_cotacao) {
        pendencias.push(`Item "${item.descricao_item}": faltam orçamentos (mínimo 3 cotações obrigatórias).`);
      }

      if (!item.tem_nota_fiscal) {
        pendencias.push(`Item "${item.descricao_item}": Nota Fiscal / Documento Fiscal não anexado.`);
      }

      if (!item.tem_comprovante_pagamento) {
        pendencias.push(`Item "${item.descricao_item}": Comprovante de pagamento bancário não anexado.`);
      }

      if (!item.certidoes_validas_pagamento) {
        pendencias.push(`Item "${item.descricao_item}": Certidões negativas incompletas ou vencidas.`);
      }
    }

    return pendencias;
  }
};

function mentionsBoolean(valor) {
  return valor === true || valor === 'true' || valor === '1' || valor === 1 || valor === 'on';
}

function _parseMoeda(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;
  if (!valor) return 0;
  const limpo = String(valor)
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = parseFloat(limpo);
  return Number.isFinite(num) ? num : 0;
}

function _normalizarLinhasDesembolso(linhas) {
  if (!Array.isArray(linhas)) return [];
  return linhas.map((linha, idx) => {
    const meses = Array.isArray(linha.meses)
      ? Array.from({ length: 12 }, (_, mIdx) => _parseMoeda(linha.meses[mIdx] || 0))
      : Array.from({ length: 12 }, (_, mIdx) => _parseMoeda(linha[`mes_${String(mIdx + 1).padStart(2, '0')}`] || 0));

    const totalLinha = Number(meses.reduce((acc, v) => acc + v, 0).toFixed(2));

    return {
      id: linha.id || idx + 1,
      despesa: String(linha.despesa || 'CORRENTE').toUpperCase() === 'CAPITAL' ? 'CAPITAL' : 'CORRENTE',
      meta: String(linha.meta || '').trim(),
      meses,
      total_linha: totalLinha
    };
  });
}

module.exports = despesaController;