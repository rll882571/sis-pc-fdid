const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

// Rotas públicas de autenticação
router.get('/login', authController.exibirLogin);
router.post('/login', authController.processarLogin);
router.get('/logout', authController.logout);

// Recuperação de senha
router.get('/esqueci-senha', authController.exibirEsqueciSenha);
router.post('/esqueci-senha', authController.processarEsqueciSenha);

// Alteração de senha do utilizador autenticado
router.post(
  '/alterar-senha',
  authController.exigirAutenticacao,
  authController.alterarSenha
);

module.exports = router;