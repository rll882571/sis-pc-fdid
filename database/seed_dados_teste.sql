USE sispc_fdid;

-- 1. OSC de Teste
INSERT INTO oscs (id, razao_social, nome_fantasia, cnpj, endereco, municipio, uf, email, dirigente_nome)
VALUES (
  1,
  'INSTITUTO IRMÃ GIULIANA GALLI',
  'IIGG',
  '10.965.634/0001-32',
  'Rua Antonio Botelho, 715 - Serrinha',
  'Fortaleza',
  'CE',
  'financeiro@gotasdeamor.net',
  'Massimo Baraglia'
);

-- 2. Usuários de Teste
-- Senha padrão para ambos os usuários de teste: "123456"
-- Hash bcrypt gerado para "123456": $2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy
INSERT INTO usuarios (id, osc_id, nome, email, cpf_cnpj, senha_hash, perfil, senha_padrao) VALUES
(
  1,
  NULL,
  'Pedro Henrique dos Santos Silva',
  'natec@mpce.mp.br',
  '11111111111',
  '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
  'NATEC',
  0
),
(
  2,
  1,
  'Dina Quintas (Coordenação IIGG)',
  'osc@iigg.org.br',
  '10965634000132',
  '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
  'OSC',
  0
);

-- 3. Parceria / Termo de Fomento
INSERT INTO parcerias (
  id, osc_id, termo_numero, processo_numero, titulo_projeto, exercicio,
  valor_global, banco_nome, banco_agencia, banco_conta, data_inicio, data_fim
) VALUES (
  1,
  1,
  '02/2025',
  '002/2025/CEG/FDID',
  'Escola Inclusiva: Direitos que Transformam',
  2026,
  413840.00,
  'Banco do Brasil',
  '3515-7',
  '18.852-2',
  '2026-01-15',
  '2026-12-31'
);

-- 4. Rubricas do Plano de Trabalho
INSERT INTO rubricas_plano_trabalho (
  id, parceria_id, meta_numero, meta_descricao, codigo_natureza, natureza_despesa,
  descricao_item, unidade_medida, quantidade_programada, valor_unitario_aprovado, valor_total_aprovado
) VALUES
(1, 1, '01', 'Aquisição de Mobiliário e Equipamentos Adaptados', '4422.52.00', 'CAPITAL', 'Tatames 1x1 20mm', 'Unidade', 368, 136.17, 50109.33),
(2, 1, '01', 'Aquisição de Mobiliário e Equipamentos Adaptados', '4422.52.00', 'CAPITAL', 'Piso Emborrachado para Playground 50x50', 'Unidade', 127, 252.17, 32025.17),
(3, 1, '01', 'Aquisição de Mobiliário e Equipamentos Adaptados', '4422.52.00', 'CAPITAL', 'Conjuntos de Mesas e Cadeiras Infantis', 'Unidade', 53, 2198.62, 116526.67),
(4, 1, '01', 'Aquisição de Mobiliário e Equipamentos Adaptados', '4422.52.00', 'CAPITAL', 'Estantes Escolares', 'Unidade', 11, 2567.00, 28237.00),
(5, 1, '02', 'Equipe Técnica Especializada', '333980.39.00', 'CORRENTE', 'Psicólogo - Atendimento Infantil', 'Mês', 10, 10560.00, 105600.00),
(6, 1, '02', 'Equipe Técnica Especializada', '333980.39.00', 'CORRENTE', 'Educador Ambiental', 'Mês', 7, 7776.00, 54432.00);

-- 5. Prestação de Contas da 1ª Parcela
INSERT INTO prestacoes_contas (
  id, parceria_id, numero_parcela, tipo_prestacao, periodo_inicio, periodo_fim,
  valor_repassado, data_repasse, ordem_bancaria_numero, status, unidade_atual
) VALUES (
  1,
  1,
  1,
  'PARCIAL',
  '2026-02-05',
  '2026-06-30',
  278677.17,
  '2026-01-15',
  '100.121.129',
  'EM_ANALISE_NATEC',
  'NATEC/MPCE'
);

-- 6. Lançamentos de Despesas da 1ª Parcela
INSERT INTO despesas (
  id, prestacao_id, rubrica_id, origem_recurso, tipo_lancamento, categoria_manual,
  credor_nome, credor_cpf_cnpj, fornecedor_mei, tipo_documento, numero_documento,
  data_emissao, forma_pagamento, data_pagamento, quantidade_executada,
  valor_bruto, valor_iss_retido, valor_pago, menciona_termo_fomento,
  descricao_detalhada, qtd_cotacoes, tem_nota_fiscal, tem_comprovante_pagamento,
  certidoes_validas_pagamento, status_auditoria
) VALUES
(
  1, 1, 5, '1', 'DESPESA_NORMAL', 'SERVICO_PJ',
  'RAYANNE DE CASTRO ROCHA LTDA', '57802270000133', 0, 'NFS-e', '31',
  '2026-04-01', 'OB', '2026-04-01', 1,
  9504.00, 206.24, 9297.76, 1,
  'Serviços economicamente mensuráveis - Pagamento Psicóloga (Ref. Março/2026)',
  3, 1, 1, 1, 'APROVADO'
),
(
  2, 1, 5, '1', 'DESPESA_NORMAL', 'SERVICO_PJ',
  'RAYANNE DE CASTRO ROCHA LTDA', '57802270000133', 0, 'NFS-e', '33',
  '2026-04-30', 'OB', '2026-04-30', 1,
  9504.00, 206.24, 9297.76, 1,
  'Serviços economicamente mensuráveis - Pagamento Psicóloga (Ref. Abril/2026)',
  3, 1, 1, 1, 'APROVADO'
),
(
  3, 1, 6, '1', 'DESPESA_NORMAL', 'SERVICO_PJ',
  'MARCELO DE FREITAS MEDEIROS NETO', '62345610000184', 1, 'NFS-e', '8',
  '2026-04-30', 'OB', '2026-04-30', 1,
  5760.00, 0.00, 5760.00, 1,
  'Serviços economicamente mensuráveis - Pagamento Educador Ambiental (MEI)',
  3, 1, 1, 1, 'APROVADO'
),
(
  4, 1, 1, '1', 'DESPESA_NORMAL', 'EQUIPAMENTO',
  'D&G COMERCIO E SERVIÇOS LTDA', '19201732000178', 0, 'DANFE', '2979',
  '2026-05-08', 'OB', '2026-05-08', 495,
  81834.57, 0.00, 81834.57, 1,
  'Bens e Serviços economicamente mensuráveis - Pisos emborrachados e tatames',
  3, 1, 1, 1, 'APROVADO'
),
(
  5, 1, NULL, '1', 'IMPOSTO_RETIDO', 'IMPOSTO_RETIDO',
  'PREFEITURA MUNICIPAL DE FORTALEZA', NULL, 0, 'BOLETO', '2026.03205393-27',
  '2026-05-08', 'OB', '2026-05-08', 1,
  412.48, 0.00, 412.48, 1,
  'Imposto Sobre Serviço - ISS Retido (NFS-e 31 e 33)',
  0, 1, 1, 1, 'APROVADO'
),
(
  6, 1, 3, '1', 'DESPESA_NORMAL', 'EQUIPAMENTO',
  'NEW QUALITTY COMERCIAL LTDA', '32279634000102', 0, 'DANFE', '686',
  '2026-05-22', 'OB', '2026-05-22', 53,
  104820.00, 0.00, 104820.00, 1,
  'Bens e Serviços economicamente mensuráveis - Móveis escolares (53 conjuntos)',
  3, 1, 1, 1, 'APROVADO'
);

-- 7. Conciliação Bancária (Anexo V)
INSERT INTO conciliacoes_bancarias (
  prestacao_id, data_referencia_extrato, saldo_extrato_final, rendimentos_financeiros,
  tarifas_cobradas, tarifas_estornadas, extratos_anexados
) VALUES (
  1, '2026-07-29', 37908.74, 7662.14, 124.90, 124.90, 1
);

-- 8. Histórico de Tramitação
INSERT INTO historico_tramitacao (prestacao_id, status_anterior, status_novo, unidade_destino, responsavel_id, motivo)
VALUES
(1, NULL, 'EM_PREENCHIMENTO', 'OSC', 2, 'Início do preenchimento da Prestação de Contas da 1ª Parcela.'),
(1, 'EM_PREENCHIMENTO', 'EM_ANALISE_NATEC', 'NATEC/MPCE', 2, 'Documentação completa submetida para análise técnica do NATEC.');