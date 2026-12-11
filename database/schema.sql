CREATE DATABASE IF NOT EXISTS sispc_fdid
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE sispc_fdid;

-- ============================================================================
-- 1. ORGANIZAÇÕES DA SOCIEDADE CIVIL (OSCs / CONVENENTES)
-- ============================================================================
CREATE TABLE oscs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  razao_social VARCHAR(200) NOT NULL,
  nome_fantasia VARCHAR(150),
  cnpj VARCHAR(18) NOT NULL UNIQUE,
  endereco VARCHAR(255),
  municipio VARCHAR(100) DEFAULT 'Fortaleza',
  uf CHAR(2) DEFAULT 'CE',
  telefone VARCHAR(30),
  email VARCHAR(150),
  dirigente_nome VARCHAR(150) NOT NULL,
  dirigente_cpf VARCHAR(14),
  ativo TINYINT(1) DEFAULT 1,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ============================================================================
-- 2. USUÁRIOS DO SISTEMA (OSC, ANALISTAS NATEC E ADMINISTRADORES FDID)
-- ============================================================================
CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  osc_id INT NULL,
  nome VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  cpf_cnpj VARCHAR(18) NOT NULL UNIQUE,
  senha_hash VARCHAR(255) NOT NULL,
  perfil ENUM('OSC', 'NATEC', 'ADMIN') NOT NULL DEFAULT 'OSC',
  senha_padrao TINYINT(1) DEFAULT 1,
  ativo TINYINT(1) DEFAULT 1,
  reset_token VARCHAR(100) NULL,
  reset_expira_em DATETIME NULL,
  ultimo_acesso DATETIME NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_usuarios_osc FOREIGN KEY (osc_id) REFERENCES oscs(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ============================================================================
-- 3. PARCERIAS / TERMOS DE FOMENTO E CONVÊNIOS
-- ============================================================================
CREATE TABLE parcerias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  osc_id INT NOT NULL,
  termo_numero VARCHAR(50) NOT NULL,
  processo_numero VARCHAR(60),
  titulo_projeto VARCHAR(255) NOT NULL,
  exercicio INT NOT NULL,
  valor_global DECIMAL(15,2) NOT NULL,
  banco_nome VARCHAR(100) DEFAULT 'Banco do Brasil',
  banco_agencia VARCHAR(20),
  banco_conta VARCHAR(30),
  data_inicio DATE,
  data_fim DATE,
  status ENUM('ATIVO', 'ENCERRADO', 'SUSPENSO') DEFAULT 'ATIVO',
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_parcerias_osc FOREIGN KEY (osc_id) REFERENCES oscs(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- 4. RUBRICAS DO PLANO DE TRABALHO (CAPITAL vs. CORRENTE)
-- ============================================================================
CREATE TABLE rubricas_plano_trabalho (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parceria_id INT NOT NULL,
  meta_numero VARCHAR(20) DEFAULT '01',
  meta_descricao VARCHAR(255),
  codigo_natureza VARCHAR(30) NOT NULL, -- Ex: 4422.52.00 ou 333980.39.00
  natureza_despesa ENUM('CAPITAL', 'CORRENTE') NOT NULL,
  descricao_item VARCHAR(255) NOT NULL,
  unidade_medida VARCHAR(50) DEFAULT 'Unidade',
  quantidade_programada DECIMAL(10,2) NOT NULL DEFAULT 1,
  valor_unitario_aprovado DECIMAL(15,2) NOT NULL,
  valor_total_aprovado DECIMAL(15,2) NOT NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rubricas_parceria FOREIGN KEY (parceria_id) REFERENCES parcerias(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- 5. PRESTAÇÕES DE CONTAS POR PARCELA (PARCIAL OU FINAL)
-- ============================================================================
CREATE TABLE prestacoes_contas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parceria_id INT NOT NULL,
  numero_parcela INT NOT NULL DEFAULT 1,
  tipo_prestacao ENUM('PARCIAL', 'FINAL') NOT NULL DEFAULT 'PARCIAL',
  periodo_inicio DATE NOT NULL,
  periodo_fim DATE NOT NULL,
  valor_repassado DECIMAL(15,2) NOT NULL,
  data_repasse DATE NULL,
  ordem_bancaria_numero VARCHAR(60) NULL,
  total_acumulado_anterior DECIMAL(15,2) DEFAULT 0.00,
  status ENUM(
    'EM_PREENCHIMENTO',
    'EM_ANALISE_NATEC',
    'DEVOLVIDO_DILIGENCIA',
    'APROVADO_CEG',
    'APROVADO_COM_RESSALVAS',
    'REPROVADO'
  ) NOT NULL DEFAULT 'EM_PREENCHIMENTO',
  unidade_atual VARCHAR(60) DEFAULT 'OSC',
  prazo_diligencia DATE NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_prestacoes_parceria FOREIGN KEY (parceria_id) REFERENCES parcerias(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- 6. DESPESAS E LANÇAMENTOS FINANCEIROS DA PARCELA (ANEXO II)
-- ============================================================================
CREATE TABLE despesas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  prestacao_id INT NOT NULL,
  rubrica_id INT NULL,
  origem_recurso CHAR(1) DEFAULT '1', -- 1-Concedente, 2-Executor, 3-Outros
  tipo_lancamento ENUM(
    'DESPESA_NORMAL',
    'IMPOSTO_RETIDO',
    'TARIFA_BANCARIA',
    'TARIFA_ESTORNADA'
  ) NOT NULL DEFAULT 'DESPESA_NORMAL',
  categoria_manual ENUM(
    'MATERIAL',
    'EQUIPAMENTO',
    'SERVICO_PJ',
    'SERVICO_PF',
    'FOLHA',
    'BUFFET',
    'COMBUSTIVEL',
    'IMPOSTO_RETIDO'
  ) NOT NULL DEFAULT 'MATERIAL',
  credor_nome VARCHAR(200) NOT NULL,
  credor_cpf_cnpj VARCHAR(18) NULL,
  fornecedor_mei TINYINT(1) DEFAULT 0,
  tipo_documento VARCHAR(30) NOT NULL, -- NF, NFS-e, DANFE, BOLETO, RECIBO_RPA, FOLHA
  numero_documento VARCHAR(60) NOT NULL,
  data_emissao DATE NOT NULL,
  forma_pagamento VARCHAR(30) DEFAULT 'OB', -- OB, TED, PIX, BOLETO
  data_pagamento DATE NOT NULL,
  quantidade_executada DECIMAL(10,2) DEFAULT 1,
  valor_bruto DECIMAL(15,2) NOT NULL,
  valor_iss_retido DECIMAL(15,2) DEFAULT 0.00,
  valor_inss_retido DECIMAL(15,2) DEFAULT 0.00,
  valor_ir_retido DECIMAL(15,2) DEFAULT 0.00,
  valor_pago DECIMAL(15,2) NOT NULL,
  menciona_termo_fomento TINYINT(1) DEFAULT 1,
  descricao_detalhada TEXT NULL,
  dispensa_cotacao TINYINT(1) DEFAULT 0,
  estornada TINYINT(1) DEFAULT 0,
  -- Indicadores consolidados do dossiê
  qtd_cotacoes INT DEFAULT 0,
  tem_nota_fiscal TINYINT(1) DEFAULT 0,
  tem_comprovante_pagamento TINYINT(1) DEFAULT 0,
  certidoes_validas_pagamento TINYINT(1) DEFAULT 0,
  -- Campos de auditoria do NATEC (chave verde/vermelho)
  status_auditoria ENUM('PENDENTE', 'APROVADO', 'GLOSADO', 'REGULARIZADO') DEFAULT 'PENDENTE',
  valor_glosado DECIMAL(15,2) DEFAULT 0.00,
  motivo_glosa TEXT NULL,
  auditado_por INT NULL,
  auditado_em DATETIME NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_despesas_prestacao FOREIGN KEY (prestacao_id) REFERENCES prestacoes_contas(id) ON DELETE CASCADE,
  CONSTRAINT fk_despesas_rubrica FOREIGN KEY (rubrica_id) REFERENCES rubricas_plano_trabalho(id) ON DELETE SET NULL,
  CONSTRAINT fk_despesas_auditor FOREIGN KEY (auditado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ============================================================================
-- 7. ANEXOS DEDICADOS POR DESPESA (COTAÇÕES 1/2/3, NF, RECIBO, 5 CERTIDÕES, FOTOS)
-- ============================================================================
CREATE TABLE despesa_anexos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  despesa_id INT NOT NULL,
  tipo_anexo ENUM(
    'cotacao_1',
    'cotacao_2',
    'cotacao_3',
    'nota_fiscal',
    'recibo',
    'comprovante_pagamento',
    'certidao_federal',
    'certidao_estadual',
    'certidao_municipal',
    'certidao_fgts',
    'certidao_cndt',
    'evidencia_execucao'
  ) NOT NULL,
  nome_original VARCHAR(255) NOT NULL,
  caminho_arquivo VARCHAR(500) NOT NULL,
  fornecedor_cotacao VARCHAR(200) NULL,
  valor_cotacao DECIMAL(15,2) NULL,
  data_validade DATE NULL,
  enviado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_anexos_despesa FOREIGN KEY (despesa_id) REFERENCES despesas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- 8. CONCILIAÇÃO BANCÁRIA E RENDIMENTOS FINANCEIROS (ANEXO V)
-- ============================================================================
CREATE TABLE conciliacoes_bancarias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  prestacao_id INT NOT NULL UNIQUE,
  data_referencia_extrato DATE NULL,
  saldo_extrato_final DECIMAL(15,2) DEFAULT 0.00,
  rendimentos_financeiros DECIMAL(15,2) DEFAULT 0.00,
  valores_nao_debitados DECIMAL(15,2) DEFAULT 0.00,
  tarifas_cobradas DECIMAL(15,2) DEFAULT 0.00,
  tarifas_estornadas DECIMAL(15,2) DEFAULT 0.00,
  extratos_anexados TINYINT(1) DEFAULT 0,
  caminho_extrato_cc VARCHAR(500) NULL,
  caminho_extrato_aplicacao VARCHAR(500) NULL,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_conciliacao_prestacao FOREIGN KEY (prestacao_id) REFERENCES prestacoes_contas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- 9. CHAT DE DILIGÊNCIAS POR ITEM (ANALISTA NATEC <-> OSC)
-- ============================================================================
CREATE TABLE diligencias_mensagens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  despesa_id INT NOT NULL,
  usuario_id INT NOT NULL,
  tipo ENUM('DILIGENCIA', 'RESPOSTA_OSC', 'GLOSA_APONTAMENTO', 'RESOLVIDO') DEFAULT 'DILIGENCIA',
  texto TEXT NOT NULL,
  lida TINYINT(1) DEFAULT 0,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mensagens_despesa FOREIGN KEY (despesa_id) REFERENCES despesas(id) ON DELETE CASCADE,
  CONSTRAINT fk_mensagens_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- 10. HISTÓRICO DE TRAMITAÇÃO E PARECERES CONCLUSIVOS (NATEC -> CEG/FDID)
-- ============================================================================
CREATE TABLE historico_tramitacao (
  id INT AUTO_INCREMENT PRIMARY KEY,
  prestacao_id INT NOT NULL,
  status_anterior VARCHAR(60) NULL,
  status_novo VARCHAR(60) NOT NULL,
  unidade_destino VARCHAR(60) NOT NULL,
  responsavel_id INT NOT NULL,
  motivo TEXT NOT NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_historico_prestacao FOREIGN KEY (prestacao_id) REFERENCES prestacoes_contas(id) ON DELETE CASCADE,
  CONSTRAINT fk_historico_usuario FOREIGN KEY (responsavel_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE pareceres_tecnicos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  prestacao_id INT NOT NULL UNIQUE,
  analista_id INT NOT NULL,
  status_final ENUM('APROVADO_CEG', 'APROVADO_COM_RESSALVAS', 'REPROVADO') NOT NULL,
  texto_conclusao TEXT NOT NULL,
  ressalvas TEXT NULL,
  emitido_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_parecer_prestacao FOREIGN KEY (prestacao_id) REFERENCES prestacoes_contas(id) ON DELETE CASCADE,
  CONSTRAINT fk_parecer_analista FOREIGN KEY (analista_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;