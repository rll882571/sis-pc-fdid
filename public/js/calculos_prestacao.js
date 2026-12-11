/**
 * SISPC-FDID | Cálculos Financeiros e Validações em Tempo Real (Client-Side)
 * - Cálculo automático de retenções tributárias (ISS, INSS, IR) e valor líquido
 * - Bloqueio automático de retenções quando fornecedor for MEI
 * - Validação de menor preço entre Cotação 1, Cotação 2 e Cotação 3
 * - Cálculo da Conciliação Bancária (Anexo V: Recebido + Rendimentos - Executado)
 */

const CalculosPrestacao = {
  init() {
    this.vincularEventosDespesa();
    this.vincularEventosConciliacao();
  },

  /**
   * Formata número para Moeda Brasileira (R$)
   */
  formatarMoeda(valor) {
    return Number(valor || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  },

  /**
   * Converte texto formatado (ex: "1.250,50" ou "1250.50") em float seguro
   */
  parseNumero(valor) {
    if (typeof valor === 'number') return valor;
    if (!valor) return 0;
    const limpo = String(valor)
      .replace(/R\$\s?/g, '')
      .replace(/\./g, '')
      .replace(',', '.')
      .trim();
    const num = parseFloat(limpo);
    return Number.isNaN(num) ? 0 : num;
  },

  /**
   * Vincula campos do formulário de lançamento de despesa
   */
  vincularEventosDespesa() {
    const inputBruto = document.getElementById('valor_bruto');
    const inputIss = document.getElementById('valor_iss_retido');
    const inputInss = document.getElementById('valor_inss_retido');
    const inputIr = document.getElementById('valor_ir_retido');
    const checkMei = document.getElementById('fornecedor_mei');
    const selectRubrica = document.getElementById('rubrica_id');

    if (!inputBruto) return;

    const recalcular = () => {
      const bruto = this.parseNumero(inputBruto.value);
      const isMei = checkMei ? checkMei.checked : false;

      // Se for MEI, zera e desabilita campos de retenção tributária
      if (isMei) {
        if (inputIss) { inputIss.value = '0.00'; inputIss.disabled = true; }
        if (inputInss) { inputInss.value = '0.00'; inputInss.disabled = true; }
        if (inputIr) { inputIr.value = '0.00'; inputIr.disabled = true; }
      } else {
        if (inputIss) inputIss.disabled = false;
        if (inputInss) inputInss.disabled = false;
        if (inputIr) inputIr.disabled = false;
      }

      const iss = isMei ? 0 : this.parseNumero(inputIss?.value);
      const inss = isMei ? 0 : this.parseNumero(inputInss?.value);
      const ir = isMei ? 0 : this.parseNumero(inputIr?.value);

      const totalRetencoes = Number((iss + inss + ir).toFixed(2));
      const valorLiquido = Number((bruto - totalRetencoes).toFixed(2));

      const displayLiquido = document.getElementById('display_valor_liquido');
      const displayRetencoes = document.getElementById('display_total_retencoes');

      if (displayLiquido) {
        displayLiquido.textContent = this.formatarMoeda(valorLiquido);
        displayLiquido.style.color = valorLiquido <= 0 ? '#b91c1c' : '#116944';
      }

      if (displayRetencoes) {
        displayRetencoes.textContent = this.formatarMoeda(totalRetencoes);
      }

      // Valida teto da rubrica selecionada
      this.validarSaldoRubrica(selectRubrica, bruto);
    };

    [inputBruto, inputIss, inputInss, inputIr].forEach((el) => {
      if (el) el.addEventListener('input', recalcular);
    });

    if (checkMei) checkMei.addEventListener('change', recalcular);
    if (selectRubrica) selectRubrica.addEventListener('change', recalcular);

    recalcular();
  },

  /**
   * Verifica se o valor bruto ultrapassa o saldo disponível da rubrica no Plano de Trabalho
   */
  validarSaldoRubrica(selectRubrica, valorBruto) {
    const alertaTeto = document.getElementById('alerta_saldo_rubrica');
    if (!selectRubrica || !alertaTeto) return;

    const opcaoSelecionada = selectRubrica.options[selectRubrica.selectedIndex];
    const saldoDisponivel = parseFloat(opcaoSelecionada?.dataset?.saldo || '0');

    if (selectRubrica.value && valorBruto > saldoDisponivel + 0.01) {
      alertaTeto.style.display = 'block';
      alertaTeto.textContent = `Atenção: O valor bruto (${this.formatarMoeda(valorBruto)}) excede o saldo disponível da rubrica (${this.formatarMoeda(saldoDisponivel)}).`;
    } else {
      alertaTeto.style.display = 'none';
    }
  },

  /**
   * Calcula o menor preço e a economia em relação ao teto entre as 3 cotações
   */
  avaliarCotacoesLocais(valores = [], valorTeto = 0) {
    const validos = valores.map((v) => this.parseNumero(v)).filter((v) => v > 0);
    if (validos.length === 0) return null;

    const menor = Math.min(...validos);
    const media = validos.reduce((acc, v) => acc + v, 0) / validos.length;
    const economia = valorTeto > 0 ? Math.max(0, valorTeto - menor) : 0;

    return {
      menorPreco: menor,
      mediaPrecos: Number(media.toFixed(2)),
      economia: Number(economia.toFixed(2))
    };
  },

  /**
   * Calcula e valida a Conciliação Bancária em tempo real (Anexo V)
   */
  vincularEventosConciliacao() {
    const inputSaldoExtrato = document.getElementById('saldo_extrato_final');
    const inputRendimentos = document.getElementById('rendimentos_financeiros');
    const inputTarifasCobradas = document.getElementById('tarifas_cobradas');
    const inputTarifasEstornadas = document.getElementById('tarifas_estornadas');

    if (!inputSaldoExtrato) return;

    const recalcularConciliacao = () => {
      const saldoRemanescenteBase = parseFloat(inputSaldoExtrato.dataset.saldoRemanescente || '0');
      const saldoExtrato = this.parseNumero(inputSaldoExtrato.value);
      const rendimentos = this.parseNumero(inputRendimentos?.value);
      const cobradas = this.parseNumero(inputTarifasCobradas?.value);
      const estornadas = this.parseNumero(inputTarifasEstornadas?.value);

      // Fórmula oficial: Saldo Remanescente da Parcela + Rendimentos Financeiros
      const saldoEsperado = Number((saldoRemanescenteBase + rendimentos).toFixed(2));
      const diferenca = Number((saldoExtrato - saldoEsperado).toFixed(2));
      const tarifaPendente = Number((cobradas - estornadas).toFixed(2));

      const elEsperado = document.getElementById('display_saldo_esperado');
      const elStatusConciliacao = document.getElementById('status_conciliacao_badge');
      const elAlertaTarifa = document.getElementById('alerta_tarifa_bancaria');

      if (elEsperado) {
        elEsperado.textContent = this.formatarMoeda(saldoEsperado);
      }

      if (elStatusConciliacao) {
        if (Math.abs(diferenca) < 0.01) {
          elStatusConciliacao.className = 'badge-doc badge-ok';
          elStatusConciliacao.textContent = '✓ Conciliado com o Extrato (Diferença R$ 0,00)';
        } else {
          elStatusConciliacao.className = 'badge-doc badge-glosa';
          elStatusConciliacao.textContent = `✕ Divergência de ${this.formatarMoeda(diferenca)}`;
        }
      }

      if (elAlertaTarifa) {
        if (tarifaPendente > 0) {
          elAlertaTarifa.style.display = 'block';
          elAlertaTarifa.textContent = `Tarifa bancária sem estorno identificada: ${this.formatarMoeda(tarifaPendente)}. O Manual FDID veda o custeio de tarifas com recursos do projeto.`;
        } else {
          elAlertaTarifa.style.display = 'none';
        }
      }
    };

    [inputSaldoExtrato, inputRendimentos, inputTarifasCobradas, inputTarifasEstornadas].forEach((el) => {
      if (el) el.addEventListener('input', recalcularConciliacao);
    });

    recalcularConciliacao();
  }
};

document.addEventListener('DOMContentLoaded', () => {
  CalculosPrestacao.init();
});