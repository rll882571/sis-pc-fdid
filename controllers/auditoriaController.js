const AuditoriaModel = require('../models/auditoria');
const DespesaModel = require('../models/despesa');
const ParceriaModel = require('../models/parceria');

/**
 * Controlador responsável pelo fluxo de análise técnica do NATEC / FDID:
 * - Conferência linha a linha (chaves verde/vermelho)
 * - Cálculo de conciliação financeira e percentuais de execução
 * - Registro de glosas e chat de diligência por item
 * - Devolução para ajustes da OSC ou aprovação final para o CEG/FDID
 */
const auditoriaController = {

  /**
   * 1. Exibe o Painel Principal de Auditoria de uma Parcela/Prestação
   * Rota sugerida: GET /natec/auditoria/:prestacaoId
   */
  async painelAuditoria(req, res) {
    try {
      const { prestacaoId } = req.params;

      // Busca dados gerais do Termo de Fomento, OSC e Parcela
      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      if (!prestacao) {
        return res.status(404).render('partials/erro', {
          mensagem: 'Prestação de contas não encontrada.'
        });
      }

      // Busca todas as despesas, guias de impostos e ocorrências bancárias da parcela
      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);

      // Busca extratos bancários e rendimentos financeiros informados
      const conciliacao = await AuditoriaModel.obterDadosConciliacao(prestacaoId);

      // Calcula os indicadores financeiros oficiais do Parecer NATEC
      const resumoFinanceiro = auditoriaController._calcularIndicadores(
        prestacao,
        itensLancados,
        conciliacao
      );

      // Executa verificações automáticas de conformidade (Manual FDID)
      const checklistAutomatico = auditoriaController._verificarRegrasManuais(
        itensLancados,
        conciliacao,
        resumoFinanceiro
      );

      // Busca histórico de tramitação da prestação
      const historico = await AuditoriaModel.listarHistorico(prestacaoId);

      return res.render('natec/painel-auditoria', {
        usuario: req.session?.usuario || { nome: 'Analista NATEC', perfil: 'NATEC' },
        prestacao,
        itensLancados,
        conciliacao,
        resumoFinanceiro,
        checklistAutomatico,
        historico
      });
    } catch (error) {
      console.error('[auditoriaController.painelAuditoria] Erro:', error);
      return res.status(500).send('Erro interno ao carregar o painel de auditoria.');
    }
  },

  /**
   * 2. Exibe os detalhes completos de um item específico para análise minuciosa
   * (Cotações 1, 2 e 3, NF, Comprovante, 5 Certidões, Fotos e Chat de Diligência)
   * Rota sugerida: GET /natec/auditoria/item/:itemId
   */
  async analisarItem(req, res) {
    try {
      const { itemId } = req.params;

      const item = await DespesaModel.buscarDetalhesCompletos(itemId);
      if (!item) {
        return res.status(404).json({ sucesso: false, mensagem: 'Item não encontrado.' });
      }

      const mensagens = await AuditoriaModel.listarMensagensItem(itemId);

      return res.render('natec/analisar-item', {
        usuario: req.session?.usuario || { nome: 'Analista NATEC', perfil: 'NATEC' },
        item,
        mensagens
      });
    } catch (error) {
      console.error('[auditoriaController.analisarItem] Erro:', error);
      return res.status(500).send('Erro ao carregar detalhes do item para auditoria.');
    }
  },

  /**
   * 3. Alterna o status da chave de auditoria de uma linha (Verde = APROVADO / Vermelho = GLOSADO)
   * Rota sugerida: POST /natec/auditoria/item/:itemId/status
   */
  async alternarStatusItem(req, res) {
    try {
      const { itemId } = req.params;
      const { status_auditoria, valor_glosado, motivo_glosa } = req.body;
      const analistaId = req.session?.usuario?.id || 1;

      const statusPermitidos = ['APROVADO', 'GLOSADO', 'PENDENTE', 'REGULARIZADO'];
      if (!statusPermitidos.includes(status_auditoria)) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Status de auditoria inválido.'
        });
      }

      // Se marcado como GLOSADO (vermelho), exige justificativa técnica
      if (status_auditoria === 'GLOSADO' && (!motivo_glosa || motivo_glosa.trim() === '')) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'É obrigatório informar o motivo técnico ao glosar uma despesa.'
        });
      }

      const valorGlosaNumerico = status_auditoria === 'GLOSADO'
        ? parseFloat(valor_glosado || 0)
        : 0;

      await AuditoriaModel.atualizarStatusItem({
        itemId,
        status_auditoria,
        valor_glosado: valorGlosaNumerico,
        motivo_glosa: status_auditoria === 'GLOSADO' ? motivo_glosa.trim() : null,
        analistaId
      });

      // Se houver motivo de glosa, registra automaticamente no chat de diligência do item
      if (status_auditoria === 'GLOSADO' && motivo_glosa) {
        await AuditoriaModel.registrarMensagemItem({
          itemId,
          usuarioId: analistaId,
          tipo: 'GLOSA_APONTAMENTO',
          texto: `GLOSA REGISTRADA: ${motivo_glosa.trim()}`
        });
      }

      return res.json({
        sucesso: true,
        mensagem: `Item atualizado para ${status_auditoria}.`,
        status_auditoria,
        valor_glosado: valorGlosaNumerico
      });
    } catch (error) {
      console.error('[auditoriaController.alternarStatusItem] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao atualizar status do item.'
      });
    }
  },

  /**
   * 4. Adiciona uma mensagem de diligência no envelope do item (Analista <-> OSC)
   * Rota sugerida: POST /natec/auditoria/item/:itemId/mensagem
   */
  async enviarMensagemDiligencia(req, res) {
    try {
      const { itemId } = req.params;
      const { texto, tipo } = req.body;
      const usuarioId = req.session?.usuario?.id || 1;

      if (!texto || texto.trim() === '') {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'O texto da diligência não pode estar vazio.'
        });
      }

      const novaMensagem = await AuditoriaModel.registrarMensagemItem({
        itemId,
        usuarioId,
        tipo: tipo || 'DILIGENCIA',
        texto: texto.trim()
      });

      return res.json({
        sucesso: true,
        mensagem: 'Mensagem registrada com sucesso.',
        dados: novaMensagem
      });
    } catch (error) {
      console.error('[auditoriaController.enviarMensagemDiligencia] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao registrar mensagem de diligência.'
      });
    }
  },

  /**
   * 5. Devolve a prestação de contas para a OSC corrigir pendências/glosas (com prazo em dias)
   * Rota sugerida: POST /natec/auditoria/:prestacaoId/devolver
   */
  async devolverParaOSC(req, res) {
    try {
      const { prestacaoId } = req.params;
      const { despacho_diligencia, prazo_dias } = req.body;
      const analistaId = req.session?.usuario?.id || 1;

      const dias = parseInt(prazo_dias, 10) || 15;
      const dataLimite = new Date();
      dataLimite.setDate(dataLimite.getDate() + dias);

      await AuditoriaModel.tramitarPrestacao({
        prestacaoId,
        novoStatus: 'DEVOLVIDO_DILIGENCIA',
        unidadeDestino: 'OSC',
        responsavelId: analistaId,
        motivo: despacho_diligencia || `Devolvido para saneamento de diligências (Prazo: ${dias} dias).`,
        prazoLimite: dataLimite
      });

      return res.json({
        sucesso: true,
        mensagem: `Prestação devolvida à OSC com prazo de ${dias} dias.`
      });
    } catch (error) {
      console.error('[auditoriaController.devolverParaOSC] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao devolver prestação de contas para a OSC.'
      });
    }
  },

  /**
   * 6. Gera a minuta e visualiza o Parecer Técnico Conclusivo do NATEC
   * Rota sugerida: GET /natec/auditoria/:prestacaoId/parecer
   */
  async exibirParecerConclusivo(req, res) {
    try {
      const { prestacaoId } = req.params;

      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);
      const conciliacao = await AuditoriaModel.obterDadosConciliacao(prestacaoId);
      const resumoFinanceiro = auditoriaController._calcularIndicadores(
        prestacao,
        itensLancados,
        conciliacao
      );

      return res.render('natec/parecer-conclusivo', {
        usuario: req.session?.usuario || { nome: 'Analista NATEC', perfil: 'NATEC' },
        prestacao,
        itensLancados,
        conciliacao,
        resumoFinanceiro,
        dataEmissao: new Date().toLocaleDateString('pt-BR')
      });
    } catch (error) {
      console.error('[auditoriaController.exibirParecerConclusivo] Erro:', error);
      return res.status(500).send('Erro ao gerar visualização do parecer técnico.');
    }
  },

  /**
   * 7. Aprova o Parecer Técnico e encaminha os autos para deliberação do CEG/FDID
   * Rota sugerida: POST /natec/auditoria/:prestacaoId/aprovar
   */
  async aprovarEEncaminharCEG(req, res) {
    try {
      const { prestacaoId } = req.params;
      const { texto_conclusao, ressalvas } = req.body;
      const analistaId = req.session?.usuario?.id || 1;

      // Impede aprovação final se ainda houver itens marcados como GLOSADO sem regularização
      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);
      const itensPendentes = itensLancados.filter(
        (item) => item.status_auditoria === 'GLOSADO' || item.status_auditoria === 'PENDENTE'
      );

      if (itensPendentes.length > 0 && !ressalvas) {
        return res.status(400).json({
          sucesso: false,
          mensagem: `Existem ${itensPendentes.length} item(ns) glosado(s) ou pendente(s). Regularize-os ou registre aprovação com ressalvas.`
        });
      }

      const statusFinal = itensPendentes.length > 0 ? 'APROVADO_COM_RESSALVAS' : 'APROVADO_CEG';

      await AuditoriaModel.salvarParecerFinal({
        prestacaoId,
        analistaId,
        statusFinal,
        textoConclusao: texto_conclusao,
        ressalvas: ressalvas || null
      });

      await AuditoriaModel.tramitarPrestacao({
        prestacaoId,
        novoStatus: statusFinal,
        unidadeDestino: 'CEG/FDID',
        responsavelId: analistaId,
        motivo: 'Parecer Técnico Conclusivo emitido pelo NATEC e encaminhado ao Conselho Gestor (CEG/FDID).'
      });

      return res.json({
        sucesso: true,
        mensagem: 'Parecer Técnico aprovado e encaminhado ao CEG/FDID com sucesso.'
      });
    } catch (error) {
      console.error('[auditoriaController.aprovarEEncaminharCEG] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao finalizar e encaminhar o parecer ao CEG/FDID.'
      });
    }
  },

  /**
   * MÉTODO AUXILIAR INTERNO:
   * Calcula todos os números oficiais do Parecer NATEC e Anexo V
   */
  _calcularIndicadores(prestacao, itensLancados, conciliacao) {
    const valorGlobalProjeto = Number(prestacao.valor_global || 0);
    const valorRepassadoParcela = Number(prestacao.valor_repassado || 0);
    const rendimentosAplicacao = Number(conciliacao.rendimentos_financeiros || 0);
    const saldoExtratoBancario = Number(conciliacao.saldo_extrato_final || 0);

    let totalExecutado = 0;
    let totalCapital = 0;
    let totalCorrente = 0;
    let totalGlosado = 0;

    for (const item of itensLancados) {
      // Ignora tarifas bancárias estornadas na soma de execução do objeto
      if (item.tipo_lancamento === 'TARIFA_ESTORNADA') continue;

      const valor = Number(item.valor_pago || 0);
      totalExecutado += valor;

      if (item.natureza_despesa === 'CAPITAL') {
        totalCapital += valor;
      } else if (item.natureza_despesa === 'CORRENTE') {
        totalCorrente += valor;
      }

      if (item.status_auditoria === 'GLOSADO') {
        totalGlosado += Number(item.valor_glosado || valor);
      }
    }

    // Fórmula oficial NATEC: Recebido + Rendimentos - Executado = Saldo Final
    const saldoRemanescenteParcela = valorRepassadoParcela - totalExecutado;
    const saldoCalculadoSistema = valorRepassadoParcela + rendimentosAplicacao - totalExecutado;
    const diferencaConciliacao = Number((saldoExtratoBancario - saldoCalculadoSistema).toFixed(2));

    // Percentuais do Parecer Técnico
    const percentualRepasseGlobal = valorGlobalProjeto > 0
      ? ((valorRepassadoParcela / valorGlobalProjeto) * 100).toFixed(2)
      : '0.00';

    const percentualExecucaoParcela = valorRepassadoParcela > 0
      ? ((totalExecutado / valorRepassadoParcela) * 100).toFixed(2)
      : '0.00';

    return {
      valorGlobalProjeto,
      valorRepassadoParcela,
      rendimentosAplicacao,
      totalExecutado,
      totalCapital,
      totalCorrente,
      totalGlosado,
      saldoRemanescenteParcela,
      saldoCalculadoSistema,
      saldoExtratoBancario,
      diferencaConciliacao,
      conciliacaoBate: Math.abs(diferencaConciliacao) < 0.01,
      percentualRepasseGlobal,
      percentualExecucaoParcela
    };
  },

  /**
   * MÉTODO AUXILIAR INTERNO:
   * Valida automaticamente os requisitos do Manual de Prestação de Contas do FDID
   */
  _verificarRegrasManuais(itensLancados, conciliacao, resumoFinanceiro) {
    const despesasReais = itensLancados.filter(
      (i) => i.tipo_lancamento !== 'IMPOSTO_RETIDO' && i.tipo_lancamento !== 'TARIFA_ESTORNADA'
    );

    const todasComTresCotacoes = despesasReais.every(
      (d) => Number(d.qtd_cotacoes || 0) >= 3 || d.dispensa_cotacao === true
    );

    const todasCertidoesValidas = despesasReais.every(
      (d) => d.certidoes_validas_pagamento === true
    );

    const tarifasSemEstorno = itensLancados.some(
      (i) => i.tipo_lancamento === 'TARIFA_BANCARIA' && !i.estornada
    );

    return {
      tresCotacoesConferidas: todasComTresCotacoes,
      certidoesFiscaisEmDia: todasCertidoesValidas,
      conciliacaoBancariaOk: resumoFinanceiro.conciliacaoBate,
      rendimentosComprovados: conciliacao.extratos_anexados === true,
      semDespesasVedadas: !tarifasSemEstorno
    };
  }
};

module.exports = auditoriaController;