const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../models/db');

/**
 * Controlador de Autenticação e Controle de Acesso (Sis-PC FDID)
 * Gerencia login, logout, troca obrigatória de senha padrão,
 * recuperação de senha e middlewares de autorização por perfil (OSC / NATEC / ADMIN).
 */
const authController = {

  /**
   * 1. Exibe a tela de login
   */
  exibirLogin(req, res) {
    if (req.session && req.session.usuario) {
      return authController._redirecionarPorPerfil(req.session.usuario, res);
    }

    return res.render('auth/login', {
      erro: req.flash ? req.flash('erro') : null,
      sucesso: req.flash ? req.flash('sucesso') : null
    });
  },

  /**
   * 2. Processa o login (CPF/CNPJ ou E-mail + Senha)
   */
  async processarLogin(req, res) {
    try {
      const { login, senha } = req.body;

      if (!login || !senha) {
        return res.render('auth/login', {
          erro: 'Informe seu CPF/CNPJ ou e-mail e sua senha.',
          sucesso: null
        });
      }

      // Remove pontuação caso o usuário digite CPF ou CNPJ formatado
      const loginLimpo = login.trim();
      const documentoNumerico = loginLimpo.replace(/\D/g, '');

      const [usuarios] = await db.query(
        `SELECT u.id, u.nome, u.email, u.cpf_cnpj, u.senha_hash, u.perfil,
                u.senha_padrao, u.ativo, u.osc_id, o.razao_social AS osc_nome
           FROM usuarios u
           LEFT JOIN oscs o ON o.id = u.osc_id
          WHERE u.email = ? OR u.cpf_cnpj = ? OR u.cpf_cnpj = ?
          LIMIT 1`,
        [loginLimpo, loginLimpo, documentoNumerico]
      );

      if (!usuarios || usuarios.length === 0) {
        return res.render('auth/login', {
          erro: 'Usuário ou senha inválidos.',
          sucesso: null
        });
      }

      const usuario = usuarios[0];

      if (!usuario.ativo) {
        return res.render('auth/login', {
          erro: 'Seu acesso está desativado. Entre em contato com a coordenação do FDID.',
          sucesso: null
        });
      }

      const senhaConfere = await bcrypt.compare(senha, usuario.senha_hash);
      if (!senhaConfere) {
        return res.render('auth/login', {
          erro: 'Usuário ou senha inválidos.',
          sucesso: null
        });
      }

      // Grava os dados essenciais na sessão
      req.session.usuario = {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        cpf_cnpj: usuario.cpf_cnpj,
        perfil: usuario.perfil, // 'OSC', 'NATEC' ou 'ADMIN'
        osc_id: usuario.osc_id || null,
        osc_nome: usuario.osc_nome || null,
        senha_padrao: Boolean(usuario.senha_padrao)
      };

      // Atualiza data/hora do último acesso
      await db.query('UPDATE usuarios SET ultimo_acesso = NOW() WHERE id = ?', [usuario.id]);

      return authController._redirecionarPorPerfil(req.session.usuario, res);
    } catch (error) {
      console.error('[authController.processarLogin] Erro:', error);
      return res.status(500).render('auth/login', {
        erro: 'Erro interno ao processar o login. Tente novamente.',
        sucesso: null
      });
    }
  },

  /**
   * 3. Encerra a sessão do usuário
   */
  logout(req, res) {
    req.session.destroy((err) => {
      if (err) {
        console.error('[authController.logout] Erro ao destruir sessão:', err);
      }
      res.clearCookie('connect.sid');
      return res.redirect('/auth/login');
    });
  },

  /**
   * 4. Exibe a tela de recuperação de senha
   */
  exibirEsqueciSenha(req, res) {
    return res.render('auth/esqueci-senha', {
      erro: null,
      sucesso: null
    });
  },

  /**
   * 5. Gera token de redefinição de senha
   */
  async processarEsqueciSenha(req, res) {
    try {
      const { email } = req.body;

      if (!email) {
        return res.render('auth/esqueci-senha', {
          erro: 'Informe o e-mail cadastrado.',
          sucesso: null
        });
      }

      const [usuarios] = await db.query(
        'SELECT id, nome, email FROM usuarios WHERE email = ? AND ativo = 1 LIMIT 1',
        [email.trim()]
      );

      // Mensagem neutra por segurança (não revela se o e-mail existe ou não)
      const mensagemSucesso =
        'Se o e-mail estiver cadastrado, enviaremos as instruções de redefinição de senha.';

      if (!usuarios || usuarios.length === 0) {
        return res.render('auth/esqueci-senha', {
          erro: null,
          sucesso: mensagemSucesso
        });
      }

      const token = crypto.randomBytes(32).toString('hex');
      const expiracao = new Date(Date.now() + 60 * 60 * 1000); // 1 hora

      await db.query(
        'UPDATE usuarios SET reset_token = ?, reset_expira_em = ? WHERE id = ?',
        [token, expiracao, usuarios[0].id]
      );

      // Log para desenvolvimento local (substituir por Nodemailer em produção)
      console.log(`[Sis-PC FDID] Link de recuperação para ${usuarios[0].email}: /auth/redefinir-senha/${token}`);

      return res.render('auth/esqueci-senha', {
        erro: null,
        sucesso: mensagemSucesso
      });
    } catch (error) {
      console.error('[authController.processarEsqueciSenha] Erro:', error);
      return res.status(500).render('auth/esqueci-senha', {
        erro: 'Erro ao solicitar recuperação de senha.',
        sucesso: null
      });
    }
  },

  /**
   * 6. Altera a senha do usuário logado (remove o alerta de senha padrão)
   */
  async alterarSenha(req, res) {
    try {
      const usuarioId = req.session?.usuario?.id;
      const { senha_atual, nova_senha, confirmar_senha } = req.body;

      if (!usuarioId) {
        return res.status(401).json({ sucesso: false, mensagem: 'Sessão expirada.' });
      }

      if (!nova_senha || nova_senha.length < 6) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'A nova senha deve ter no mínimo 6 caracteres.'
        });
      }

      if (nova_senha !== confirmar_senha) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'A confirmação da nova senha não confere.'
        });
      }

      const [usuarios] = await db.query(
        'SELECT senha_hash FROM usuarios WHERE id = ? LIMIT 1',
        [usuarioId]
      );

      if (!usuarios || usuarios.length === 0) {
        return res.status(404).json({ sucesso: false, mensagem: 'Usuário não encontrado.' });
      }

      const senhaAtualValida = await bcrypt.compare(senha_atual, usuarios[0].senha_hash);
      if (!senhaAtualValida) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'A senha atual informada está incorreta.'
        });
      }

      const novoHash = await bcrypt.hash(nova_senha, 10);

      await db.query(
        'UPDATE usuarios SET senha_hash = ?, senha_padrao = 0 WHERE id = ?',
        [novoHash, usuarioId]
      );

      req.session.usuario.senha_padrao = false;

      return res.json({
        sucesso: true,
        mensagem: 'Senha alterada com sucesso.'
      });
    } catch (error) {
      console.error('[authController.alterarSenha] Erro:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro interno ao atualizar a senha.'
      });
    }
  },

  /**
   * MIDDLEWARE 1: Garante que o usuário está autenticado
   */
  exigirAutenticacao(req, res, next) {
    if (req.session && req.session.usuario) {
      res.locals.usuario = req.session.usuario;
      return next();
    }
    return res.redirect('/auth/login');
  },

  /**
   * MIDDLEWARE 2: Restringe acesso por perfil ('OSC', 'NATEC', 'ADMIN')
   * Uso: authController.exigirPerfil(['NATEC', 'ADMIN'])
   */
  exigirPerfil(perfisPermitidos = []) {
    return (req, res, next) => {
      const usuario = req.session?.usuario;
      if (!usuario) {
        return res.redirect('/auth/login');
      }

      if (!perfisPermitidos.includes(usuario.perfil)) {
        return res.status(403).render('partials/erro', {
          mensagem: 'Acesso negado: seu perfil não possui permissão para acessar esta área.'
        });
      }

      return next();
    };
  },

  /**
   * Método auxiliar para direcionar cada perfil ao seu painel inicial
   */
  _redirecionarPorPerfil(usuario, res) {
    if (usuario.perfil === 'OSC') {
      return res.redirect('/osc/dashboard');
    }
    if (usuario.perfil === 'NATEC' || usuario.perfil === 'ADMIN') {
      return res.redirect('/natec/painel');
    }
    return res.redirect('/auth/login');
  }
};

module.exports = authController;