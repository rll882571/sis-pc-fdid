const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const relatorioController = require('../controllers/relatorioController');

// Rotas partilhadas entre OSC e NATEC para emissão dos Anexos Oficiais e Dossiês
router.use(authController.exigirAutenticacao);

// Anexos Oficiais do FDID/MPCE
router.get('/:prestacaoId/anexo-ii', relatorioController.gerarAnexoII);
router.get('/item/:itemId/anexo-iii', relatorioController.gerarAnexoIIIPorItem);
router.get('/:prestacaoId/anexo-iv', relatorioController.gerarAnexoIV);
router.get('/:prestacaoId/anexo-v', relatorioController.gerarAnexoV);

// Árvore de pastas numeradas (padrão Manual FDID) e exportação CSV
router.get('/:prestacaoId/mapa-dossie', relatorioController.gerarMapaDossieCompleto);
router.get('/:prestacaoId/exportar-csv', relatorioController.exportarCSV);

module.exports = router;