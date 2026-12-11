const db = require('./db');

const ParceriaModel = {

  /**
   * Lista todas as parcerias / Termos de Fomento de uma OSC
   */
  async listarPorOSC(oscId) {
    const [rows] = await db.query(
      `SELECT p.*, o.razao_social AS osc_nome, o.cnpj AS osc_cnpj, o.dirigente_nome
         FROM parcerias p
         INNER JOIN oscs o ON o.id = p.osc_id
        WHERE p.osc_id = ?
        ORDER BY p.exercicio DESC, p.id DESC`,
      [oscId]
    );
    return rows;
  },

  /**
   * Busca dados completos de uma parceria pelo ID
   */
  async buscarPorId(parceriaId) {
    const [rows] = await db.query(
      `SELECT p.*, o.razao_social AS osc_nome, o.cnpj AS osc_cnpj,
              o.endereco AS osc_endereco, o.municipio AS osc_municipio,
              o.uf AS osc_uf, o.dirigente_nome
         FROM parcerias p
         INNER JOIN oscs o ON o.id = p.osc_id
        WHERE p.id = ?
        LIMIT 1`,
      [parceriaId]
    );
    return rows[0] || null;
  },

  /**
   * Lista todas as prestações de contas vinculadas às parcerias de uma OSC
   */
  async listarPrestacoesPorOSC(oscId) {
    const [rows] = await db.query(
      `SELECT pc.*, p.termo_numero, p.titulo_projeto, p.valor_global,
              o.razao_social AS osc_nome
         FROM prestacoes_contas pc
         INNER JOIN parcerias p ON p.id = pc.parceria_id
         INNER JOIN oscs o ON o.id = p.osc_id
        WHERE p.osc_id = ?
        ORDER BY pc.numero_parcela ASC, pc.id DESC`,
      [oscId]
    );
    return rows;
  },

  /**
   * Busca uma prestação de contas específica com os dados da parceria e da OSC
   */
  async buscarPrestacaoPorId(prestacaoId) {
    const [rows] = await db.query(
      `SELECT pc.*, p.termo_numero, p.processo_numero, p.titulo_projeto,
              p.exercicio, p.valor_global, p.banco_nome, p.banco_agencia,
              p.banco_conta, p.osc_id, o.razao_social AS osc_nome,
              o.cnpj AS osc_cnpj, o.dirigente_nome
         FROM prestacoes_contas pc
         INNER JOIN parcerias p ON p.id = pc.parceria_id
         INNER JOIN oscs o ON o.id = p.osc_id
        WHERE pc.id = ?
        LIMIT 1`,
      [prestacaoId]
    );
    return rows[0] || null;
  },

  /**
   * Lista todas as rubricas do Plano de Trabalho já calculando o valor executado e o saldo disponível
   */
  async listarRubricasComSaldos(parceriaId) {
    const [rows] = await db.query(
      `SELECT r.*,
              COALESCE(SUM(CASE WHEN d.tipo_lancamento != 'TARIFA_ESTORNADA' THEN d.valor_bruto ELSE 0 END), 0) AS valor_executado,
              COALESCE(SUM(CASE WHEN d.tipo_lancamento != 'TARIFA_ESTORNADA' THEN d.quantidade_executada ELSE 0 END), 0) AS quantidade_executada,
              (r.valor_total_aprovado - COALESCE(SUM(CASE WHEN d.tipo_lancamento != 'TARIFA_ESTORNADA' THEN d.valor_bruto ELSE 0 END), 0)) AS saldo_financeiro,
              (r.quantidade_programada - COALESCE(SUM(CASE WHEN d.tipo_lancamento != 'TARIFA_ESTORNADA' THEN d.quantidade_executada ELSE 0 END), 0)) AS saldo_fisico
         FROM rubricas_plano_trabalho r
         LEFT JOIN despesas d ON d.rubrica_id = r.id
        WHERE r.parceria_id = ?
        GROUP BY r.id
        ORDER BY r.meta_numero ASC, r.natureza_despesa ASC, r.id ASC`,
      [parceriaId]
    );
    return rows;
  },

  /**
   * Busca uma rubrica específica com seu saldo financeiro atualizado
   */
  async buscarRubricaPorId(rubricaId) {
    const [rows] = await db.query(
      `SELECT r.*,
              COALESCE(SUM(CASE WHEN d.tipo_lancamento != 'TARIFA_ESTORNADA' THEN d.valor_bruto ELSE 0 END), 0) AS valor_executado,
              (r.valor_total_aprovado - COALESCE(SUM(CASE WHEN d.tipo_lancamento != 'TARIFA_ESTORNADA' THEN d.valor_bruto ELSE 0 END), 0)) AS saldo_financeiro
         FROM rubricas_plano_trabalho r
         LEFT JOIN despesas d ON d.rubrica_id = r.id
        WHERE r.id = ?
        GROUP BY r.id
        LIMIT 1`,
      [rubricaId]
    );
    return rows[0] || null;
  }
};

module.exports = ParceriaModel;