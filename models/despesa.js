const db = require('./db');

const DespesaModel = {

  /**
   * Lista todas as despesas e lançamentos de uma prestação de contas
   */
  async listarPorPrestacao(prestacaoId) {
    const [rows] = await db.query(
      `SELECT d.*,
              r.codigo_natureza,
              COALESCE(r.natureza_despesa, 'CORRENTE') AS natureza_despesa,
              COALESCE(r.descricao_item, d.descricao_detalhada) AS descricao_item
         FROM despesas d
         LEFT JOIN rubricas_plano_trabalho r ON r.id = d.rubrica_id
        WHERE d.prestacao_id = ?
        ORDER BY d.data_pagamento ASC, d.id ASC`,
      [prestacaoId]
    );
    return rows;
  },

  /**
   * Busca os detalhes completos de uma despesa e todos os seus anexos vinculados
   */
  async buscarDetalhesCompletos(itemId) {
    const [rows] = await db.query(
      `SELECT d.*,
              r.codigo_natureza,
              COALESCE(r.natureza_despesa, 'CORRENTE') AS natureza_despesa,
              COALESCE(r.descricao_item, d.descricao_detalhada) AS descricao_item,
              r.valor_total_aprovado AS teto_rubrica
         FROM despesas d
         LEFT JOIN rubricas_plano_trabalho r ON r.id = d.rubrica_id
        WHERE d.id = ?
        LIMIT 1`,
      [itemId]
    );

    if (!rows || rows.length === 0) return null;

    const item = rows[0];
    item.anexos = await DespesaModel.listarAnexosPorItem(itemId);
    return item;
  },

  /**
   * Insere uma nova despesa no banco e retorna o ID gerado
   */
  async criar(dados) {
    const [result] = await db.query(
      `INSERT INTO despesas (
        prestacao_id, rubrica_id, origem_recurso, tipo_lancamento, categoria_manual,
        credor_nome, credor_cpf_cnpj, fornecedor_mei, tipo_documento, numero_documento,
        data_emissao, forma_pagamento, data_pagamento, quantidade_executada,
        valor_bruto, valor_iss_retido, valor_inss_retido, valor_ir_retido,
        valor_pago, menciona_termo_fomento, descricao_detalhada
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dados.prestacao_id,
        dados.rubrica_id,
        dados.origem_recurso || '1',
        dados.tipo_lancamento || 'DESPESA_NORMAL',
        dados.categoria_manual,
        dados.credor_nome,
        dados.credor_cpf_cnpj,
        dados.fornecedor_mei,
        dados.tipo_documento,
        dados.numero_documento,
        dados.data_emissao,
        dados.forma_pagamento,
        dados.data_pagamento,
        dados.quantidade_executada,
        dados.valor_bruto,
        dados.valor_iss_retido,
        dados.valor_inss_retido,
        dados.valor_ir_retido,
        dados.valor_pago,
        dados.menciona_termo_fomento,
        dados.descricao_detalhada
      ]
    );
    return result.insertId;
  },

  /**
   * Atualiza os dados principais de uma despesa existente
   */
  async atualizar(itemId, dados) {
    await db.query(
      `UPDATE despesas SET
        rubrica_id = ?,
        categoria_manual = ?,
        credor_nome = ?,
        credor_cpf_cnpj = ?,
        fornecedor_mei = ?,
        tipo_documento = ?,
        numero_documento = ?,
        data_emissao = ?,
        forma_pagamento = ?,
        data_pagamento = ?,
        quantidade_executada = ?,
        valor_bruto = ?,
        valor_iss_retido = ?,
        valor_inss_retido = ?,
        valor_ir_retido = ?,
        valor_pago = ?,
        menciona_termo_fomento = ?,
        descricao_detalhada = ?
       WHERE id = ?`,
      [
        dados.rubrica_id,
        dados.categoria_manual,
        dados.credor_nome,
        dados.credor_cpf_cnpj,
        dados.fornecedor_mei,
        dados.tipo_documento,
        dados.numero_documento,
        dados.data_emissao,
        dados.forma_pagamento,
        dados.data_pagamento,
        dados.quantidade_executada,
        dados.valor_bruto,
        dados.valor_iss_retido,
        dados.valor_inss_retido,
        dados.valor_ir_retido,
        dados.valor_pago,
        dados.menciona_termo_fomento,
        dados.descricao_detalhada,
        itemId
      ]
    );
  },

  /**
   * Exclui uma despesa e seus registros filhos (anexos e mensagens) pelo ID
   */
  async excluir(itemId) {
    await db.query('DELETE FROM despesa_anexos WHERE despesa_id = ?', [itemId]);
    try {
      await db.query('DELETE FROM diligencia_mensagens WHERE despesa_id = ?', [itemId]);
    } catch (_) {}
    await db.query('DELETE FROM despesas WHERE id = ?', [itemId]);
  },

  /**
   * Lista todos os arquivos anexados a uma despesa
   */
  async listarAnexosPorItem(itemId) {
    const [rows] = await db.query(
      `SELECT * FROM despesa_anexos
        WHERE despesa_id = ?
        ORDER BY tipo_anexo ASC, id DESC`,
      [itemId]
    );
    return rows;
  },

  /**
   * Salva ou substitui o arquivo de uma gaveta específica (ex: cotacao_1, nota_fiscal, certidao_fgts)
   */
  async salvarAnexo(dados) {
    // Evita duplicidade na mesma gaveta
    await db.query(
      'DELETE FROM despesa_anexos WHERE despesa_id = ? AND tipo_anexo = ?',
      [dados.despesa_id, dados.tipo_anexo]
    );

    const [result] = await db.query(
      `INSERT INTO despesa_anexos (
        despesa_id, tipo_anexo, nome_original, caminho_arquivo,
        fornecedor_cotacao, valor_cotacao, data_validade
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        dados.despesa_id,
        dados.tipo_anexo,
        dados.nome_original,
        dados.caminho_arquivo,
        dados.fornecedor_cotacao,
        dados.valor_cotacao,
        dados.data_validade
      ]
    );

    return { id: result.insertId, ...dados };
  },

  /**
   * Recalcula os indicadores booleanos e contagem de cotações da despesa com base nos anexos enviados
   */
  async recalcularStatusDossie(itemId) {
    const anexos = await DespesaModel.listarAnexosPorItem(itemId);
    const tipos = new Set(anexos.map((a) => a.tipo_anexo));

    const qtdCotacoes = ['cotacao_1', 'cotacao_2', 'cotacao_3'].filter((c) => tipos.has(c)).length;
    const temNotaFiscal = tipos.has('nota_fiscal') || tipos.has('recibo') ? 1 : 0;
    const temComprovante = tipos.has('comprovante_pagamento') ? 1 : 0;

    const certidoesObrigatorias = [
      'certidao_federal',
      'certidao_estadual',
      'certidao_municipal',
      'certidao_fgts',
      'certidao_cndt'
    ];
    const certidoesCompletas = certidoesObrigatorias.every((c) => tipos.has(c)) ? 1 : 0;

    await db.query(
      `UPDATE despesas SET
        qtd_cotacoes = ?,
        tem_nota_fiscal = ?,
        tem_comprovante_pagamento = ?,
        certidoes_validas_pagamento = ?
       WHERE id = ?`,
      [qtdCotacoes, temNotaFiscal, temComprovante, certidoesCompletas, itemId]
    );

    return {
      qtdCotacoes,
      temNotaFiscal: Boolean(temNotaFiscal),
      temComprovante: Boolean(temComprovante),
      certidoesCompletas: Boolean(certidoesCompletas),
      prontoParaEnvio: qtdCotacoes >= 3 && temNotaFiscal === 1 && temComprovante === 1 && certidoesCompletas === 1
    };
  }
};

module.exports = DespesaModel;