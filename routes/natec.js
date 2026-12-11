const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const auditoriaController = require('../controllers/auditoriaController');
const ParceriaModel = require('../models/parceria');
const db = require('../models/db');

// Protege todas as rotas da equipa técnica (NATEC / FDID)
router.use(authController.exigirAutenticacao, authController.exigirPerfil(['NATEC', 'ADMIN']));

// Lista geral de prestações de contas recebidas para análise técnica
router.get('/painel', async (req, res) => {
  try {
    const [prestacoes] = await db.query(
      `SELECT pc.*, p.termo_numero, p.titulo_projeto, p.valor_global,
              o.razao_social AS osc_nome, o.cnpj AS osc_cnpj
         FROM prestacoes_contas pc
         INNER JOIN parcerias p ON p.id = pc.parceria_id
         INNER JOIN oscs o ON o.id = p.osc_id
        ORDER BY pc.atualizado_em DESC, pc.id DESC`
    );

    // Se existir pelo menos uma prestação, permite abrir o painel ou lista
    if (prestacoes.length === 1) {
      return res.redirect(`/natec/auditoria/${prestacoes[0].id}`);
    }

    return res.render('natec/lista-prestacoes', {
      usuario: req.session.usuario,
      prestacoes
    });
  } catch (error) {
    console.error('[routes/natec.js /painel] Erro:', error);
    return res.status(500).send('Erro ao carregar lista de prestações de contas.');
  }
});

// Auditoria linha a linha da parcela (chaves verde/vermelho)
router.get('/auditoria/:prestacaoId', auditoriaController.painelAuditoria);
router.get('/auditoria/item/:itemId', auditoriaController.analisarItem);
router.post('/auditoria/item/:itemId/status', auditoriaController.alternarStatusItem);
router.post('/auditoria/item/:itemId/mensagem', auditoriaController.enviarMensagemDiligencia);

// Tramitação: Devolução para diligência ou Parecer Conclusivo para o CEG/FDID
router.post('/auditoria/:prestacaoId/devolver', auditoriaController.devolverParaOSC);
router.get('/auditoria/:prestacaoId/parecer', auditoriaController.exibirParecerConclusivo);
router.post('/auditoria/:prestacaoId/aprovar', auditoriaController.aprovarEEncaminharCEG);

module.exports = router;