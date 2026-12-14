const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const router = express.Router();

const authController = require('../controllers/authController');
const despesaController = require('../controllers/despesaController');
const auditoriaController = require('../controllers/auditoriaController');

// Configuração de armazenamento dinâmico por subpasta (uploads/cotacoes, notas-fiscais, anexos-plano-tr, etc.)
const storage = multer.diskStorage({
  destination(req, file, cb) {
    const tipo = req.body.tipo_anexo || '';
    let subpasta = 'comprovantes';

    if (tipo.startsWith('cotacao_')) {
      subpasta = 'cotacoes';
    } else if (tipo === 'nota_fiscal' || tipo === 'recibo') {
      subpasta = 'notas-fiscais';
    } else if (tipo.startsWith('certidao_')) {
      subpasta = 'certidoes';
    } else if (tipo.startsWith('extrato_')) {
      subpasta = 'extratos';
    } else if (tipo === 'anexo_2' || tipo === 'anexo_3') {
      subpasta = 'anexos-plano-tr';
    }

    const destino = path.join(__dirname, '..', 'uploads', subpasta);
    fs.mkdirSync(destino, { recursive: true });
    cb(null, destino);
  },
  filename(req, file, cb) {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname).toLowerCase();
    const baseLimpa = path
      .basename(file.originalname, ext)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .substring(0, 40);

    cb(null, `${timestamp}_${baseLimpa}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter(req, file, cb) {
    const permitidos = ['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!permitidos.includes(ext)) {
      return cb(new Error('Formato não permitido. Envie apenas PDF, DOC, DOCX, PNG, JPG ou JPEG.'));
    }
    cb(null, true);
  }
});

// Protege todas as rotas do portal da OSC
router.use(authController.exigirAutenticacao, authController.exigirPerfil(['OSC', 'ADMIN']));

// Painel inicial da OSC
router.get('/dashboard', despesaController.dashboardOSC);

// Anexo 1 editável (dados estruturados da prestação)
router.post('/prestacao/:prestacaoId/anexo1/salvar', despesaController.salvarAnexo1Prestacao);

// Lançamento de despesas e upload dedicado por gaveta
router.get('/prestacao/:prestacaoId/despesas', despesaController.exibirFormularioDespesa);
router.post('/prestacao/:prestacaoId/despesa/salvar', despesaController.salvarDadosDespesa);
router.post('/prestacao/:prestacaoId/upload-anexo2', upload.single('arquivo'), despesaController.uploadAnexo2Prestacao);
router.post('/despesa/:itemId/upload', upload.single('arquivo'), despesaController.uploadAnexoDespesa);
router.post('/despesa/:itemId/excluir', despesaController.excluirDespesa);
router.delete('/despesa/:itemId', despesaController.excluirDespesa);

// Resposta da OSC no chat de diligência do item
router.post('/despesa/:itemId/mensagem', auditoriaController.enviarMensagemDiligencia);

// Resumo e Envio Final
router.get('/prestacao/:prestacaoId/resumo-envio', despesaController.exibirResumoEnvio);
router.post('/prestacao/:prestacaoId/enviar', despesaController.enviarPrestacaoFDID);

module.exports = router;