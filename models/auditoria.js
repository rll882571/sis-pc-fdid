const db = require('./db');

const AuditoriaModel = {

  /**
   * Obtém os dados da conciliação bancária (Anexo V) de uma prestação de contas
   */
  async obterDadosConciliacao(prestacaoId) {
    const [rows] = await db.query(
      'SELECT * FROM conciliacoes_bancarias WHERE prestacao_id = ? LIMIT 1',
      [prestacaoId]
    );
    return rows[0] || {
      prestacao_id: prestacaoId,
      saldo_extrato_final: 0,
      rendimentos_financeiros: 0,
      valores_nao_debitados: 0,
      tarifas_cobradas: 0,
      tarifas_estornadas: 0,
      extratos_anexados: 0
    };
  },

  /**
   * Insere ou atualiza os valores da conciliação bancária
   */
  async salvarConciliacao(dados) {
    await db.query(
      `INSERT INTO conciliacoes_bancarias (
        prestacao_id, data_referencia_extrato, saldo_extrato_final,
        rendimentos_financeiros, tarifas_cobradas, tarifas_estornadas, extratos_anexados
      ) VALUES (?, ?, ?, ?, ?, ?, 1)
      ON DUPLICATE KEY UPDATE
        data_referencia_extrato = VALUES(data_referencia_extrato),
        saldo_extrato_final = VALUES(saldo_extrato_final),
        rendimentos_financeiros = VALUES(rendimentos_financeiros),
        tarifas_cobradas = VALUES(tarifas_cobradas),
        tarifas_estornadas = VALUES(tarifas_estornadas),
        extratos_anexados = 1`,
      [
        dados.prestacao_id,
        dados.data_referencia_extrato,
        dados.saldo_extrato_final,
        dados.rendimentos_financeiros,
        dados.tarifas_cobradas,
        dados.tarifas_estornadas
      ]
    );
  },

  /**
   * Atualiza o status de auditoria (verde/vermelho) de uma linha de despesa
   */
  async atualizarStatusItem({ itemId, status_auditoria, valor_glosado, motivo_glosa, analistaId }) {
    await db.query(
      `UPDATE despesas SET
        status_auditoria = ?,
        valor_glosado = ?,
        motivo_glosa = ?,
        auditado_por = ?,
        auditado_em = NOW()
       WHERE id = ?`,
      [status_auditoria, valor_glosado, motivo_glosa, analistaId, itemId]
    );
  },

  /**
   * Lista todas as mensagens do chat de diligência de um item específico
   */
  async listarMensagensItem(itemId) {
    const [rows] = await db.query(
      `SELECT m.*, u.nome AS autor_nome, u.perfil AS autor_perfil
         FROM diligencias_mensagens m
         INNER JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.despesa_id = ?
        ORDER BY m.criado_em ASC, m.id ASC`,
      [itemId]
    );
    return rows;
  },

  /**
   * Registra uma nova mensagem de diligência ou resposta da OSC no envelope do item
   */
  async registrarMensagemItem({ itemId, usuarioId, tipo, texto }) {
    const [result] = await db.query(
      `INSERT INTO diligencias_mensagens (despesa_id, usuario_id, tipo, texto)
       VALUES (?, ?, ?, ?)`,
      [itemId, usuarioId, tipo, texto]
    );

    const [rows] = await db.query(
      `SELECT m.*, u.nome AS autor_nome, u.perfil AS autor_perfil
         FROM diligencias_mensagens m
         INNER JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.id = ?
        LIMIT 1`,
      [result.insertId]
    );
    return rows[0];
  },

  /**
   * Lista todo o histórico de tramitação da prestação de contas
   */
  async listarHistorico(prestacaoId) {
    const [rows] = await db.query(
      `SELECT h.*, u.nome AS responsavel_nome, u.perfil AS responsavel_perfil
         FROM historico_tramitacao h
         INNER JOIN usuarios u ON u.id = h.responsavel_id
        WHERE h.prestacao_id = ?
        ORDER BY h.criado_em DESC, h.id DESC`,
      [prestacaoId]
    );
    return rows;
  },

  /**
   * Tramita a prestação de contas entre unidades (OSC <-> NATEC/MPCE -> CEG/FDID) e grava o histórico
   */
  async tramitarPrestacao({ prestacaoId, novoStatus, unidadeDestino, responsavelId, motivo, prazoLimite = null }) {
    const [atual] = await db.query(
      'SELECT status FROM prestacoes_contas WHERE id = ? LIMIT 1',
      [prestacaoId]
    );
    const statusAnterior = atual[0]?.status || null;

    await db.query(
      `UPDATE prestacoes_contas SET
        status = ?,
        unidade_atual = ?,
        prazo_diligencia = ?
       WHERE id = ?`,
      [novoStatus, unidadeDestino, prazoLimite, prestacaoId]
    );

    await db.query(
      `INSERT INTO historico_tramitacao (
        prestacao_id, status_anterior, status_novo, unidade_destino, responsavel_id, motivo
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [prestacaoId, statusAnterior, novoStatus, unidadeDestino, responsavelId, motivo]
    );
  },

  /**
   * Salva o Parecer Técnico Conclusivo emitido pelo NATEC
   */
  async salvarParecerFinal({ prestacaoId, analistaId, statusFinal, textoConclusao, ressalvas }) {
    await db.query(
      `INSERT INTO pareceres_tecnicos (
        prestacao_id, analista_id, status_final, texto_conclusao, ressalvas
      ) VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        analista_id = VALUES(analista_id),
        status_final = VALUES(status_final),
        texto_conclusao = VALUES(texto_conclusao),
        ressalvas = VALUES(ressalvas),
        emitido_em = NOW()`,
      [prestacaoId, analistaId, statusFinal, textoConclusao, ressalvas]
    );
  }
};

module.exports = AuditoriaModel;