const express = require('express');
const path = require('path');
const session = require('express-session');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const oscRoutes = require('./routes/osc');
const natecRoutes = require('./routes/natec');
const prestacaoRoutes = require('./routes/prestacao');

const app = express();
const PORT = process.env.PORT || 3000;

// Configuração do motor de templates EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middlewares para leitura de formulários e JSON
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Arquivos estáticos (CSS, JS, Imagens) e diretório de Uploads
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Configuração de Sessão
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'sispc_fdid_mpce_chave_secreta_2026',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 1000 * 60 * 60 * 4 // 4 horas
    }
  })
);

// Disponibiliza o usuário logado globalmente para todas as views EJS
app.use((req, res, next) => {
  res.locals.usuario = req.session?.usuario || null;
  next();
});

// Rota raiz: redireciona conforme o perfil logado ou envia para o login
app.get('/', (req, res) => {
  if (req.session && req.session.usuario) {
    if (req.session.usuario.perfil === 'NATEC' || req.session.usuario.perfil === 'ADMIN') {
      return res.redirect('/natec/painel');
    }
    return res.redirect('/osc/dashboard');
  }
  return res.redirect('/auth/login');
});

// Registro das Rotas do Sistema
app.use('/auth', authRoutes);
app.use('/osc', oscRoutes);
app.use('/natec', natecRoutes);
app.use('/prestacao', prestacaoRoutes);

// Tratamento de rota não encontrada (404)
app.use((req, res) => {
  res.status(404).send('Página não encontrada no Sis-PC FDID.');
});

// Tratamento global de erros (incluindo erros de limite/formato do Multer)
app.use((err, req, res, next) => {
  console.error('[server.js] Erro:', err.message);
  if (req.xhr || req.headers.accept?.includes('application/json')) {
    return res.status(400).json({ sucesso: false, mensagem: err.message });
  }
  return res.status(500).send(`Erro interno no servidor: ${err.message}`);
});

app.listen(PORT, () => {
  console.log(`==========================================================`);
  console.log(` Sis-PC FDID (MPCE) rodando em: http://localhost:${PORT}`);
  console.log(`==========================================================`);
});