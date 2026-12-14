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
        itensCompletos.push(detalhe || { ...it, anexos: [] });
      }

      let despesaAtual = null;
      let mensagensDiligencia = [];

      if (itemId) {
        despesaAtual = itensCompletos.find((i) => String(i.id) === String(itemId)) || null;
        mensagensDiligencia = await AuditoriaModel.listarMensagensItem(itemId);
      }

      return res.render('osc/lancar-despesa', {
        usuario: req.session?.usuario || { nome: 'Coordenadora OSC', perfil: 'OSC' },
        prestacao,
        rubricas,
        itensLancados: itensCompletos,
        resumoParcela,
        despesaAtual,
        exibirNovoFormulario: novo === '1' || itensCompletos.length === 0,
        mensagensDiligencia
      });
    } catch (error) {
      console.error('[despesaController.exibirFormularioDespesa] Erro:', error);
      return res.status(500).send('Erro ao carregar formulário de lançamento de despesa.');
    }
  },

  /**
   * 3. Salva ou atualiza os dados principais da despesa (NF, Credor, Valores e Retenções)
   */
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
          if (anexo.caminho_arquivo && fs.existsSync(anexo.caminho_arquivo)) {
            fs.unlinkSync(anexo.caminho_arquivo);
          }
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

module.exports = despesaController;