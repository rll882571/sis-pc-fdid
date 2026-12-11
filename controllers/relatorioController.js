const path = require('path');
const fs = require('fs');
const DespesaModel = require('../models/despesa');
const ParceriaModel = require('../models/parceria');
const AuditoriaModel = require('../models/auditoria');

/**
 * Controlador de Relatórios, Anexos Oficiais e Pacote de Prestação de Contas (FDID/MPCE)
 * Gera:
 * - Anexo II: Relação de Pagamentos Efetuados (com soma auditada e retenções desmembradas)
 * - Anexo III: Folha de Rosto Individualizada por Pagamento
 * - Anexo IV: Relação de Bens Adquiridos, Produzidos ou Construídos (Natureza Capital)
 * - Anexo V: Conciliação Bancária (Saldo Extrato vs. Saldo Demonstrativo)
 * - Estrutura de Dossiê Padronizada (Pastas Numeradas conforme Manual FDID)
 */
const relatorioController = {

  /**
   * 1. Gera os dados estruturados do ANEXO II (Relação de Pagamentos Efetuados)
   */
  async gerarAnexoII(req, res) {
    try {
      const { prestacaoId } = req.params;

      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      if (!prestacao) {
        return res.status(404).json({ sucesso: false, mensagem: 'Prestação de contas não encontrada.' });
      }

      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);

      // Filtra lançamentos financeiros reais (exclui tarifas bancárias estornadas)
      const pagamentos = itensLancados
        .filter((item) => item.tipo_lancamento !== 'TARIFA_ESTORNADA')
        .map((item, index) => ({
          origem_recurso: item.origem_recurso || '1', // 1-Concedente, 2-Executor, 3-Outros
          numero_ordem: index + 1,
          favorecido_nome: item.credor_nome,
          favorecido_cnpj_cpf: relatorioController._formatarDocumento(item.credor_cpf_cnpj),
          modalidade_licitacao: item.categoria_manual === 'IMPOSTO_RETIDO' ? 'NA' : 'CC',
          documento_tipo: item.tipo_documento,
          documento_numero: item.numero_documento,
          documento_data: relatorioController._formatarDataBR(item.data_emissao),
          pagamento_forma: item.forma_pagamento || 'OB',
          pagamento_data: relatorioController._formatarDataBR(item.data_pagamento),
          natureza_despesa: item.descricao_detalhada || item.descricao_item,
          valor: Number(item.valor_pago || 0),
          valor_formatado: relatorioController._formatarMoeda(item.valor_pago)
        }));

      const totalParcela = pagamentos.reduce((acc, p) => acc + p.valor, 0);
      const totalAcumuladoAnterior = Number(prestacao.total_acumulado_anterior || 0);
      const totalAcumuladoGeral = Number((totalParcela + totalAcumuladoAnterior).toFixed(2));

      const dadosAnexoII = {
        titulo: 'PRESTAÇÃO DE CONTAS - RELAÇÃO DE PAGAMENTOS EFETUADOS',
        anexo: 'ANEXO II',
        cabecalho: {
          entidade_convenente: prestacao.osc_nome,
          processo_concessao: prestacao.processo_numero || '',
          exercicio: prestacao.exercicio || new Date().getFullYear(),
          cnpj: relatorioController._formatarDocumento(prestacao.osc_cnpj),
          convenio_numero: prestacao.termo_numero,
          uf: 'CE',
          tipo_prestacao: prestacao.tipo_prestacao || 'PARCIAL',
          periodo_inicio: relatorioController._formatarDataBR(prestacao.periodo_inicio),
          periodo_fim: relatorioController._formatarDataBR(prestacao.periodo_fim),
          parcela_numero: String(prestacao.numero_parcela || 1).padStart(2, '0')
        },
        pagamentos,
        totais: {
          total_parcela: Number(totalParcela.toFixed(2)),
          total_parcela_formatado: relatorioController._formatarMoeda(totalParcela),
          total_acumulado: totalAcumuladoGeral,
          total_acumulado_formatado: relatorioController._formatarMoeda(totalAcumuladoGeral)
        },
        autenticacao: {
          data: relatorioController._formatarDataBR(new Date()),
          dirigente_nome: prestacao.dirigente_nome || ''
        }
      };

      if (req.query.formato === 'json') {
        return res.json({ sucesso: true, dados: dadosAnexoII });
      }

      return res.render('partials/anexo-ii-impressao', {
        usuario: req.session?.usuario || null,
        dados: dadosAnexoII
      });
    } catch (error) {
      console.error('[relatorioController.gerarAnexoII] Erro:', error);
      return res.status(500).send('Erro ao gerar o Anexo II.');
    }
  },

  /**
   * 2. Gera a capa individualizada ANEXO III para um lançamento específico do dossiê
   */
  async gerarAnexoIIIPorItem(req, res) {
    try {
      const { itemId } = req.params;

      const item = await DespesaModel.buscarDetalhesCompletos(itemId);
      if (!item) {
        return res.status(404).json({ sucesso: false, mensagem: 'Lançamento não encontrado.' });
      }

      const todosItens = await DespesaModel.listarPorPrestacao(item.prestacao_id);
      const validos = todosItens.filter((i) => i.tipo_lancamento !== 'TARIFA_ESTORNADA');
      const indice = validos.findIndex((i) => String(i.id) === String(itemId));

      const dadosAnexoIII = {
        anexo: 'ANEXO III',
        linha: {
          origem_recurso: item.origem_recurso || '1',
          numero_ordem: indice >= 0 ? indice + 1 : 1,
          favorecido_nome: item.credor_nome,
          favorecido_cnpj_cpf: relatorioController._formatarDocumento(item.credor_cpf_cnpj),
          modalidade_licitacao: item.categoria_manual === 'IMPOSTO_RETIDO' ? 'NA' : 'CC',
          documento_tipo: item.tipo_documento,
          documento_numero: item.numero_documento,
          documento_data: relatorioController._formatarDataBR(item.data_emissao),
          pagamento_forma: item.forma_pagamento || 'OB',
          pagamento_data: relatorioController._formatarDataBR(item.data_pagamento),
          natureza_despesa: item.descricao_detalhada || item.descricao_item,
          valor_formatado: relatorioController._formatarMoeda(item.valor_pago)
        },
        anexos_vinculados: item.anexos || []
      };

      if (req.query.formato === 'json') {
        return res.json({ sucesso: true, dados: dadosAnexoIII });
      }

      return res.render('partials/anexo-iii-impressao', {
        usuario: req.session?.usuario || null,
        dados: dadosAnexoIII
      });
    } catch (error) {
      console.error('[relatorioController.gerarAnexoIIIPorItem] Erro:', error);
      return res.status(500).send('Erro ao gerar o Anexo III.');
    }
  },

  /**
   * 3. Gera o ANEXO IV (Relação de Bens Adquiridos, Produzidos ou Construídos)
   * Filtra automaticamente apenas as aquisições de Natureza CAPITAL
   */
  async gerarAnexoIV(req, res) {
    try {
      const { prestacaoId } = req.params;

      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      if (!prestacao) {
        return res.status(404).json({ sucesso: false, mensagem: 'Prestação de contas não encontrada.' });
      }

      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);

      // Apenas bens permanentes (Despesa de Capital)
      const bensCapital = itensLancados
        .filter((item) => item.natureza_despesa === 'CAPITAL' && item.tipo_lancamento !== 'IMPOSTO_RETIDO')
        .map((item) => {
          const qtd = Number(item.quantidade_executada || 1);
          const total = Number(item.valor_bruto || item.valor_pago || 0);
          const unitario = qtd > 0 ? Number((total / qtd).toFixed(2)) : total;

          return {
            documento_tipo: item.tipo_documento || 'NF',
            documento_numero: item.numero_documento,
            documento_data: relatorioController._formatarDataBR(item.data_emissao),
            especificacao_bem: item.descricao_detalhada || item.descricao_item,
            quantidade: qtd,
            valor_unitario: unitario,
            valor_unitario_formatado: relatorioController._formatarMoeda(unitario),
            valor_total: total,
            valor_total_formatado: relatorioController._formatarMoeda(total)
          };
        });

      const totalBens = bensCapital.reduce((acc, b) => acc + b.valor_total, 0);

      const dadosAnexoIV = {
        titulo: 'PRESTAÇÃO DE CONTAS - RELAÇÃO DE BENS ADQUIRIDOS, PRODUZIDOS OU CONSTRUÍDOS',
        anexo: 'ANEXO IV',
        cabecalho: {
          entidade_convenente: prestacao.osc_nome,
          cnpj: relatorioController._formatarDocumento(prestacao.osc_cnpj),
          convenio_numero: prestacao.termo_numero,
          exercicio: prestacao.exercicio || new Date().getFullYear(),
          uf: 'CE',
          periodo_inicio: relatorioController._formatarDataBR(prestacao.periodo_inicio),
          periodo_fim: relatorioController._formatarDataBR(prestacao.periodo_fim),
          parcela_numero: String(prestacao.numero_parcela || 1).padStart(2, '0')
        },
        bens: bensCapital,
        total: Number(totalBens.toFixed(2)),
        total_formatado: relatorioController._formatarMoeda(totalBens),
        autenticacao: {
          data: relatorioController._formatarDataBR(new Date()),
          dirigente_nome: prestacao.dirigente_nome || ''
        }
      };

      if (req.query.formato === 'json') {
        return res.json({ sucesso: true, dados: dadosAnexoIV });
      }

      return res.render('partials/anexo-iv-impressao', {
        usuario: req.session?.usuario || null,
        dados: dadosAnexoIV
      });
    } catch (error) {
      console.error('[relatorioController.gerarAnexoIV] Erro:', error);
      return res.status(500).send('Erro ao gerar o Anexo IV.');
    }
  },

  /**
   * 4. Gera o ANEXO V (Conciliação Bancária Oficial)
   */
  async gerarAnexoV(req, res) {
    try {
      const { prestacaoId } = req.params;

      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);
      const conciliacao = await AuditoriaModel.obterDadosConciliacao(prestacaoId);

      const valorRepassado = Number(prestacao.valor_repassado || 0);
      const rendimentos = Number(conciliacao?.rendimentos_financeiros || 0);
      const totalExecutado = itensLancados
        .filter((i) => i.tipo_lancamento !== 'TARIFA_ESTORNADA')
        .reduce((acc, i) => acc + Number(i.valor_pago || 0), 0);

      const saldoDemonstrativo = Number((valorRepassado + rendimentos - totalExecutado).toFixed(2));
      const saldoExtrato = Number(conciliacao?.saldo_extrato_final || 0);
      const chequesNaoCompensados = Number(conciliacao?.valores_nao_debitados || 0);

      const dadosAnexoV = {
        titulo: 'PRESTAÇÃO DE CONTAS - CONCILIAÇÃO BANCÁRIA',
        anexo: 'ANEXO V',
        cabecalho: {
          entidade_convenente: prestacao.osc_nome,
          cnpj: relatorioController._formatarDocumento(prestacao.osc_cnpj),
          convenio_numero: prestacao.termo_numero,
          exercicio: prestacao.exercicio || new Date().getFullYear(),
          uf: 'CE',
          fonte_recursos: 'FDID',
          agente_financeiro: prestacao.banco_nome || 'Banco do Brasil',
          agencia: prestacao.banco_agencia || '',
          conta_bancaria: prestacao.banco_conta || '',
          data_referencia: relatorioController._formatarDataBR(
            conciliacao?.data_referencia_extrato || prestacao.periodo_fim
          )
        },
        quadro_conciliacao: {
          item_01_saldo_extrato: relatorioController._formatarMoeda(saldoExtrato),
          item_02_menos_nao_debitados: relatorioController._formatarMoeda(chequesNaoCompensados),
          item_03_outros_debito: relatorioController._formatarMoeda(0),
          item_03_outros_credito: relatorioController._formatarMoeda(0),
          item_04_extrato_nao_contabilizado: relatorioController._formatarMoeda(0),
          item_05_saldo_demonstrativo: relatorioController._formatarMoeda(saldoDemonstrativo),
          conciliado: Math.abs(saldoExtrato - chequesNaoCompensados - saldoDemonstrativo) < 0.01
        },
        resumo_analitico: {
          valor_recebido: relatorioController._formatarMoeda(valorRepassado),
          rendimentos_financeiros: relatorioController._formatarMoeda(rendimentos),
          valor_executado: relatorioController._formatarMoeda(totalExecutado),
          saldo_final: relatorioController._formatarMoeda(saldoDemonstrativo)
        }
      };

      if (req.query.formato === 'json') {
        return res.json({ sucesso: true, dados: dadosAnexoV });
      }

      return res.render('partials/anexo-v-impressao', {
        usuario: req.session?.usuario || null,
        dados: dadosAnexoV
      });
    } catch (error) {
      console.error('[relatorioController.gerarAnexoV] Erro:', error);
      return res.status(500).send('Erro ao gerar o Anexo V.');
    }
  },

  /**
   * 5. Monta o Mapa de Pastas e Dossiê Completo no Padrão do Manual FDID (Página 25)
   * Pronto para exportação ZIP ou auditoria consolidada
   */
  async gerarMapaDossieCompleto(req, res) {
    try {
      const { prestacaoId } = req.params;

      const prestacao = await ParceriaModel.buscarPrestacaoPorId(prestacaoId);
      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);
      const conciliacao = await AuditoriaModel.obterDadosConciliacao(prestacaoId);

      const nomePastaRaiz = `Prestacao_Contas_Termo_${String(prestacao.termo_numero || '00').replace(/\W+/g, '_')}_Parcela_${String(prestacao.numero_parcela || 1).padStart(2, '0')}`;

      const pastasDespesas = [];
      let contador = 1;

      for (const item of itensLancados) {
        if (item.tipo_lancamento === 'TARIFA_ESTORNADA') continue;

        const detalhes = await DespesaModel.buscarDetalhesCompletos(item.id);
        const slugItem = relatorioController._sanitizarNomePasta(
          item.descricao_item || item.credor_nome
        );
        const prefixo = String(contador).padStart(2, '0');

        pastasDespesas.push({
          pasta: `${prefixo}_${slugItem}`,
          item_id: item.id,
          credor: item.credor_nome,
          valor: relatorioController._formatarMoeda(item.valor_pago),
          arquivos: (detalhes.anexos || []).map((anexo) => ({
            tipo: anexo.tipo_anexo,
            nome_padronizado: `${anexo.tipo_anexo.toUpperCase()}_${anexo.nome_original}`,
            caminho_local: anexo.caminho_arquivo,
            existe_no_disco: anexo.caminho_arquivo ? fs.existsSync(anexo.caminho_arquivo) : false
          }))
        });

        contador++;
      }

      return res.json({
        sucesso: true,
        pasta_raiz: nomePastaRaiz,
        destinatario_oficial: 'fdid@mpce.mp.br',
        estrutura: {
          pasta_00: {
            nome: '00_Anexos_Oficiais_e_Extratos',
            itens: [
              'Anexo_II_Relacao_Pagamentos.pdf',
              'Anexo_IV_Relacao_Bens.pdf',
              'Anexo_V_Conciliacao_Bancaria.pdf',
              'Extrato_Conta_Corrente.pdf',
              'Extrato_Aplicacao_Financeira.pdf'
            ],
            extratos_anexados: Boolean(conciliacao?.extratos_anexados)
          },
          despesas_numeradas: pastasDespesas,
          pasta_99: {
            nome: '99_Comprovacao_Metas_e_Relatorios',
            itens: ['Relatorio_Execucao_Objeto.pdf', 'Registros_Fotograficos_e_Listas.pdf']
          }
        }
      });
    } catch (error) {
      console.error('[relatorioController.gerarMapaDossieCompleto] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao montar estrutura do dossiê.'
      });
    }
  },

  /**
   * 6. Exporta a Relação de Pagamentos em CSV (compatível com Excel/LibreOffice)
   */
  async exportarCSV(req, res) {
    try {
      const { prestacaoId } = req.params;
      const itensLancados = await DespesaModel.listarPorPrestacao(prestacaoId);

      const cabecalho = [
        'REC',
        'N',
        'FAVORECIDO',
        'CNPJ_CPF',
        'LICITACAO',
        'TIPO_DOC',
        'NUM_DOC',
        'DATA_DOC',
        'FORMA_PGTO',
        'DATA_PGTO',
        'NATUREZA_DESPESA',
        'VALOR_BRUTO',
        'ISS_RETIDO',
        'VALOR_PAGO',
        'STATUS_AUDITORIA'
      ].join(';');

      const linhas = itensLancados
        .filter((i) => i.tipo_lancamento !== 'TARIFA_ESTORNADA')
        .map((item, idx) => {
          return [
            item.origem_recurso || '1',
            idx + 1,
            `"${(item.credor_nome || '').replace(/"/g, '""')}"`,
            relatorioController._formatarDocumento(item.credor_cpf_cnpj),
            item.categoria_manual === 'IMPOSTO_RETIDO' ? 'NA' : 'CC',
            item.tipo_documento || '',
            item.numero_documento || '',
            relatorioController._formatarDataBR(item.data_emissao),
            item.forma_pagamento || 'OB',
            relatorioController._formatarDataBR(item.data_pagamento),
            `"${(item.descricao_detalhada || item.descricao_item || '').replace(/"/g, '""')}"`,
            Number(item.valor_bruto || 0).toFixed(2).replace('.', ','),
            Number(item.valor_iss_retido || 0).toFixed(2).replace('.', ','),
            Number(item.valor_pago || 0).toFixed(2).replace('.', ','),
            item.status_auditoria || 'PENDENTE'
          ].join(';');
        });

      const csvConteudo = '\uFEFF' + [cabecalho, ...linhas].join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="relacao_pagamentos_parcela_${prestacaoId}.csv"`);
      return res.send(csvConteudo);
    } catch (error) {
      console.error('[relatorioController.exportarCSV] Erro:', error);
      return res.status(500).send('Erro ao exportar planilha CSV.');
    }
  },

  /**
   * MÉTODOS AUXILIARES DE FORMATAÇÃO
   */
  _formatarMoeda(valor) {
    return Number(valor || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  },

  _formatarDataBR(data) {
    if (!data) return '';
    const d = new Date(data);
    if (Number.isNaN(d.getTime())) return String(data);
    return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  },

  _formatarDocumento(doc) {
    if (!doc) return '-';
    const limpo = String(doc).replace(/\D/g, '');
    if (limpo.length === 11) {
      return limpo.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    }
    if (limpo.length === 14) {
      return limpo.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    }
    return doc;
  },

  _sanitizarNomePasta(texto) {
    return String(texto || 'Despesa')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .substring(0, 40);
  }
};

module.exports = relatorioController;