// ============================================================
// 1. MOTOR DE EVENTOS DA FOLHA DO PLANO DE TRABALHO (ANEXO 2)
// ============================================================
document.addEventListener('input', function (event) {
    const target = event.target;
    if (!target.closest('.a4-page')) return;

    // A. MÁSCARA CNPJ, CEP E CPF
    if (target.classList.contains('cnpj-input')) maskCNPJ(target);
    if (target.classList.contains('cep-input')) maskCEP(target);
    if (target.classList.contains('cpf-input')) maskCPF(target);

    // B. MÁSCARA DE MOEDA (INCLUINDO .money-mask DAS TABELAS 4.2 E 4.3)
    if (
        (target.classList.contains('bold-text') && target.closest('.currency-input')) ||
        target.classList.contains('money-input-budget') ||
        target.classList.contains('money-mask')
    ) {
        maskMoney(target);
    }

    // C. CÁLCULO EM ESCADA DO ORÇAMENTO (SEÇÃO 3)
    if (target.classList.contains('money-input-budget')) {
        calcularTotalOrcamentoResumo();
    }

    // D. RESTRIÇÃO NÚMEROS INTEIROS
    if (
        target.classList.contains('width-day') ||
        target.classList.contains('width-year') ||
        target.classList.contains('width-ddd') ||
        target.classList.contains('width-phone')
    ) {
        target.value = target.value.replace(/\D/g, '');
    }

    // Salva no localStorage do Anexo 2 apenas se não estiver editando a folha do Anexo 3
    if (!target.closest('.folha-termo-referencia')) {
        salvarFormularioAuto();
    }
}, false);

document.addEventListener('change', function (event) {
    if (event.target.closest('.a4-page') && !event.target.closest('.folha-termo-referencia')) {
        salvarFormularioAuto();
    }
});

// Bloqueia formatação ao colar em células editáveis
document.addEventListener('paste', function (event) {
    if (event.target.classList.contains('editable') && event.target.closest('.a4-page')) {
        event.preventDefault();
        const textoPuro = (event.clipboardData || window.clipboardData).getData('text');
        document.execCommand('insertText', false, textoPuro);
    }
});

// ============================================================
// 2. MÁSCARAS E VALIDAÇÕES (CPF, CNPJ, CEP, MOEDA)
// ============================================================
function maskCNPJ(input) {
    let value = input.value.replace(/\D/g, '').slice(0, 14);
    value = value.replace(/^(\d{2})(\d)/, '$1.$2');
    value = value.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
    value = value.replace(/\.(\d{3})(\d)/, '.$1/$2');
    value = value.replace(/(\d{4})(\d)/, '$1-$2');
    input.value = value;
}

function maskCEP(input) {
    let value = input.value.replace(/\D/g, '').slice(0, 8);
    value = value.replace(/^(\d{5})(\d)/, '$1-$2');
    input.value = value;
}

function maskCPF(input) {
    let value = input.value.replace(/\D/g, '').slice(0, 11);
    value = value.replace(/(\d{3})(\d)/, '$1.$2');
    value = value.replace(/(\d{3})(\d)/, '$1.$2');
    value = value.replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    input.value = value;
}

function validarCPF(cpf) {
    cpf = cpf.replace(/[^\d]+/g, '');
    if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
    let soma = 0, resto;
    for (let i = 1; i <= 9; i++) soma += parseInt(cpf.substring(i - 1, i)) * (11 - i);
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== parseInt(cpf.substring(9, 10))) return false;
    soma = 0;
    for (let i = 1; i <= 10; i++) soma += parseInt(cpf.substring(i - 1, i)) * (12 - i);
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === parseInt(cpf.substring(10, 11));
}

function validarCNPJ(cnpj) {
    cnpj = cnpj.replace(/[^\d]+/g, '');
    if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;
    let tamanho = cnpj.length - 2;
    let numeros = cnpj.substring(0, tamanho);
    let digitos = cnpj.substring(tamanho);
    let soma = 0, pos = tamanho - 7;
    for (let i = tamanho; i >= 1; i--) {
        soma += numeros.charAt(tamanho - i) * pos--;
        if (pos < 2) pos = 9;
    }
    let resultado = soma % 11 < 2 ? 0 : 11 - (soma % 11);
    if (resultado != digitos.charAt(0)) return false;
    tamanho = tamanho + 1;
    numeros = cnpj.substring(0, tamanho);
    soma = 0;
    pos = tamanho - 7;
    for (let i = tamanho; i >= 1; i--) {
        soma += numeros.charAt(tamanho - i) * pos--;
        if (pos < 2) pos = 9;
    }
    resultado = soma % 11 < 2 ? 0 : 11 - (soma % 11);
    return resultado == digitos.charAt(1);
}

document.addEventListener('blur', function (event) {
    if (!event.target.closest('.a4-page')) return;
    if (event.target.classList.contains('cpf-input')) {
        const val = event.target.value.trim();
        if (val !== '' && !validarCPF(val)) alert('CPF inválido! Por favor, digite um número válido.');
    }
    if (event.target.classList.contains('cnpj-input')) {
        const val = event.target.value.trim();
        if (val !== '' && !validarCNPJ(val)) alert('CNPJ inválido! Por favor, digite um número válido.');
    }
}, true);

function maskMoney(input) {
    let value = input.value.replace(/\D/g, '');
    if (value === '') {
        input.value = '0,00';
        return;
    }
    value = (parseInt(value, 10) / 100).toFixed(2) + '';
    value = value.replace('.', ',');
    value = value.replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1.');
    input.value = value;
}

function calcularTotalOrcamentoResumo() {
    const inputs = document.querySelectorAll('#folha-anexo-2 .budget-grid .money-input-budget');
    if (inputs.length < 6) return;

    const parseValor = (val) => {
        if (!val) return 0;
        return parseFloat(val.replace(/\./g, '').replace(',', '.')) || 0;
    };

    const formatarMoeda = (valor) => valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const totalConcedente = parseValor(inputs[1].value) + parseValor(inputs[2].value);
    inputs[0].value = formatarMoeda(totalConcedente);

    const totalProponente = parseValor(inputs[4].value) + parseValor(inputs[5].value);
    inputs[3].value = formatarMoeda(totalProponente);

    const inputTotal = document.getElementById('resumo-total-projeto');
    if (inputTotal) inputTotal.value = formatarMoeda(totalConcedente + totalProponente);
}

// ============================================================
// 3. PERSISTÊNCIA AUTOMÁTICA DO ANEXO 2 (LOCALSTORAGE)
// ============================================================
function capturarDadosEstruturados() {
    const backup = {
        camposPorId: {},
        tbodyCronogramaHtml: '',
        linhasCronograma: [],
        desembolsoConcedenteTabela1: [],
        desembolsoConcedenteTabela2: [],
        tabelasDesembolsoContrapartida: [],
        tbodyDespesasHtml: '',
        linhasDespesas: []
    };

    // 1. Cronograma de Execução (4.1)
    const tbodyCrono = document.querySelector('#cronograma-table tbody');
    if (tbodyCrono) {
        backup.tbodyCronogramaHtml = tbodyCrono.innerHTML;
        tbodyCrono.querySelectorAll('tr').forEach(row => {
            backup.linhasCronograma.push({
                unidade: row.children[3]?.querySelector('input')?.value || '',
                qtd: row.children[4]?.querySelector('input')?.value || '',
                inicio: row.children[5]?.querySelector('input')?.value || '',
                termino: row.children[6]?.querySelector('input')?.value || ''
            });
        });
    }

    // 2. Desembolso do Concedente (4.2 - Tabela 1 e Tabela 2)
    document.querySelectorAll('#tabela-desembolso-concedente-1 tbody tr').forEach(row => {
        const tipo = row.classList.contains('linha-corrente') ? 'corrente' : 'capital';
        const meta = row.querySelector('.meta-desembolso')?.innerText.trim() || '';
        const meses = [];
        row.querySelectorAll('input.money-mask').forEach(inp => meses.push(inp.value));
        backup.desembolsoConcedenteTabela1.push({ tipo, meta, meses });
    });

    document.querySelectorAll('#tabela-desembolso-concedente-2 tbody tr').forEach(row => {
        const tipo = row.classList.contains('linha-corrente') ? 'corrente' : 'capital';
        const meta = row.querySelector('.meta-desembolso')?.innerText.trim() || '';
        const meses = [];
        row.querySelectorAll('input.money-mask').forEach(inp => meses.push(inp.value));
        backup.desembolsoConcedenteTabela2.push({ tipo, meta, meses });
    });

    // 3. Desembolso da Contrapartida (4.3)
    const secaoContrapartida = document.getElementById('secao-contrapartida-4-3');
    if (secaoContrapartida) {
        secaoContrapartida.querySelectorAll('.static-table').forEach((tabela, indexTabela) => {
            tabela.querySelectorAll('tbody tr').forEach((row, indexRow) => {
                const meta = row.querySelector('.editable')?.innerText.trim() || '';
                const valoresMeses = [];
                row.querySelectorAll('input.money-mask').forEach(inp => valoresMeses.push(inp.value));
                backup.tabelasDesembolsoContrapartida.push({ indexTabela, indexRow, meta, valoresMeses });
            });
        });
    }

    // 4. Detalhamento das Despesas (5)
    const tbodyDesp = document.querySelector('#tabela-despesas-unica tbody');
    if (tbodyDesp) {
        backup.tbodyDespesasHtml = tbodyDesp.innerHTML;
        tbodyDesp.querySelectorAll('tr').forEach(row => {
            backup.linhasDespesas.push({
                tipo: row.classList.contains('linha-corrente') ? 'corrente' : 'capital',
                codigo: row.querySelector('.input-codigo-despesa')?.value || '',
                desc: row.querySelector('.editable')?.innerHTML || '',
                unid: row.children[2]?.querySelector('input')?.value || '',
                qtd: row.children[3]?.querySelector('input')?.value || '',
                vConced: row.querySelector('.valor-conced')?.value || '0,00',
                vPropon: row.querySelector('.valor-propon')?.value || '0,00'
            });
        });
    }

    // 5. Campos com ID do Anexo 2
    document.querySelectorAll('#folha-anexo-2 input[id], #folha-anexo-2 textarea[id], #folha-anexo-2 select[id], #folha-anexo-2 div[id].editable').forEach(el => {
        if (el.type === 'checkbox') {
            backup.camposPorId[el.id] = el.checked;
        } else if (el.classList.contains('editable')) {
            backup.camposPorId[el.id] = el.innerText;
        } else {
            backup.camposPorId[el.id] = el.value;
        }
    });

    return backup;
}

function aplicarDadosEstruturados(dados) {
    if (!dados) return;

    // 1. Restaura Cronograma de Execução (4.1)
    const tbodyCrono = document.querySelector('#cronograma-table tbody');
    if (tbodyCrono && dados.tbodyCronogramaHtml) {
        tbodyCrono.innerHTML = dados.tbodyCronogramaHtml;
        if (Array.isArray(dados.linhasCronograma)) {
            const linhas = tbodyCrono.querySelectorAll('tr');
            dados.linhasCronograma.forEach((item, idx) => {
                if (linhas[idx]) {
                    const r = linhas[idx];
                    if (r.children[3]?.querySelector('input')) r.children[3].querySelector('input').value = item.unidade || '';
                    if (r.children[4]?.querySelector('input')) r.children[4].querySelector('input').value = item.qtd || '';
                    if (r.children[5]?.querySelector('input')) r.children[5].querySelector('input').value = item.inicio || '';
                    if (r.children[6]?.querySelector('input')) r.children[6].querySelector('input').value = item.termino || '';
                }
            });
        }
    }

    // 2. Restaura Desembolso do Concedente (4.2)
    const tbodyDesemp1 = document.getElementById('tbody-desembolso-concedente-1');
    const tbodyDesemp2 = document.getElementById('tbody-desembolso-concedente-2');
    if (tbodyDesemp1) tbodyDesemp1.innerHTML = '';
    if (tbodyDesemp2) tbodyDesemp2.innerHTML = '';

    if (Array.isArray(dados.desembolsoConcedenteTabela1)) {
        dados.desembolsoConcedenteTabela1.forEach(item => {
            addLinhaTabelaUnica('tabela-desembolso-concedente-1', item.tipo, item);
        });
    }
    if (Array.isArray(dados.desembolsoConcedenteTabela2)) {
        dados.desembolsoConcedenteTabela2.forEach(item => {
            addLinhaTabelaUnica('tabela-desembolso-concedente-2', item.tipo, item);
        });
    }

    // 3. Restaura Desembolso da Contrapartida (4.3)
    const secaoContrapartida = document.getElementById('secao-contrapartida-4-3');
    if (secaoContrapartida && Array.isArray(dados.tabelasDesembolsoContrapartida)) {
        const tabelasStatic = secaoContrapartida.querySelectorAll('.static-table');
        dados.tabelasDesembolsoContrapartida.forEach(item => {
            const tabela = tabelasStatic[item.indexTabela];
            if (tabela) {
                const row = tabela.querySelectorAll('tbody tr')[item.indexRow];
                if (row) {
                    const divMeta = row.querySelector('.editable');
                    if (divMeta) divMeta.innerText = item.meta || '';
                    const inputs = row.querySelectorAll('input.money-mask');
                    inputs.forEach((inp, idx) => {
                        if (item.valoresMeses && item.valoresMeses[idx] !== undefined) {
                            inp.value = item.valoresMeses[idx];
                        }
                    });
                }
            }
        });
    }

    // 4. Restaura Tabela de Despesas (5)
    const tbodyDesp = document.querySelector('#tabela-despesas-unica tbody');
    if (tbodyDesp) {
        if (Array.isArray(dados.linhasDespesas) && dados.linhasDespesas.length > 0) {
            tbodyDesp.innerHTML = '';
            dados.linhasDespesas.forEach(item => {
                const newRow = document.createElement('tr');
                newRow.classList.add(item.tipo === 'corrente' ? 'linha-corrente' : 'linha-capital');
                newRow.innerHTML = `
                    <td><input type="text" class="input-codigo-despesa" value="${item.codigo || ''}" placeholder="00000.00.00" readonly style="cursor: pointer; background-color: #fff;" title="Clique para selecionar o código"></td>
                    <td><div class="editable" contenteditable="true" data-placeholder="Descrição da despesa">${item.desc || ''}</div></td>
                    <td><input type="text" value="${item.unid || ''}" placeholder="Unid"></td>
                    <td><input type="text" class="width-day" value="${item.qtd || ''}" placeholder="Qtd"></td>
                    <td><input type="text" class="money-input-despesa" placeholder="0,00" readonly></td>
                    <td><input type="text" class="money-input-despesa valor-conced" value="${item.vConced || '0,00'}" placeholder="0,00"></td>
                    <td><input type="text" class="money-input-despesa valor-propon" value="${item.vPropon || '0,00'}" placeholder="0,00"></td>
                    <td class="no-print coluna-acoes">
                        <button type="button" class="btn-remove" onclick="removeLinhaDespesa(this)">×</button>
                    </td>
                `;
                tbodyDesp.appendChild(newRow);
                newRow.querySelectorAll('input, .editable').forEach(el => {
                    el.addEventListener('input', function () {
                        if (this.classList.contains('money-input-despesa')) maskMoney(this);
                        calcularTotaisTabelaDespesas();
                    });
                });
            });
        } else if (dados.tbodyDespesasHtml) {
            tbodyDesp.innerHTML = dados.tbodyDespesasHtml;
            tbodyDesp.querySelectorAll('input, .editable').forEach(el => {
                el.addEventListener('input', function () {
                    if (this.classList.contains('money-input-despesa')) maskMoney(this);
                    calcularTotaisTabelaDespesas();
                });
            });
        }
    }

    // 5. Restaura Campos com ID
    if (dados.camposPorId) {
        Object.keys(dados.camposPorId).forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                if (el.type === 'checkbox') el.checked = dados.camposPorId[id];
                else if (el.classList.contains('editable')) el.innerText = dados.camposPorId[id];
                else el.value = dados.camposPorId[id];
            }
        });
    }

    calcularTotaisTabelaDespesas();
    calcularTotalOrcamentoResumo();
}

function salvarFormularioAuto() {
    const dados = capturarDadosEstruturados();
    localStorage.setItem('AnexoDoisFDID_v1', JSON.stringify(dados));
}

function carregarFormularioAuto() {
    const salvo = localStorage.getItem('AnexoDoisFDID_v1');
    if (salvo) {
        try {
            aplicarDadosEstruturados(JSON.parse(salvo));
        } catch (e) {
            console.error('Erro ao carregar dados do Anexo 2:', e);
        }
    }
}

// ============================================================
// 4. GERENCIAMENTO DA TABELA 4.1 (CRONOGRAMA DE EXECUÇÃO)
// ============================================================
function addRow() {
    const tableBody = document.querySelector('#cronograma-table tbody');
    if (!tableBody) return;

    const newRow = document.createElement('tr');
    newRow.innerHTML = `
        <td><div class="editable" contenteditable="true"></div></td>
        <td><div class="editable" contenteditable="true"></div></td>
        <td><div class="editable" contenteditable="true"></div></td>
        <td><input type="text"></td>
        <td><input type="text"></td>
        <td><input type="text"></td>
        <td><input type="text"></td>
        <td class="no-print coluna-acoes">
            <button type="button" class="btn-remove" onclick="removeRow(this)">×</button>
        </td>
    `;

    tableBody.appendChild(newRow);
    salvarFormularioAuto();
}

function removeRow(button) {
    const row = button.closest('tr');
    if (row) {
        row.remove();
        salvarFormularioAuto();
    }
}

// ============================================================
// 4.2 CRONOGRAMA DE DESEMBOLSO DO CONCEDENTE (INDEPENDENTE)
// ============================================================
function addLinhaTabelaUnica(idTabelaAlvo, tipo, dadosLinha = null) {
    const tabela = document.getElementById(idTabelaAlvo);
    if (!tabela) return;
    const tbody = tabela.querySelector('tbody');
    if (!tbody) return;

    const rotuloTipo = tipo === 'corrente' ? 'Corrente' : 'Capital';
    const metaTexto = dadosLinha && dadosLinha.meta ? dadosLinha.meta : '';
    const mesesValores = dadosLinha && dadosLinha.meses ? dadosLinha.meses : Array(6).fill('');

    const row = document.createElement('tr');
    row.classList.add(tipo === 'corrente' ? 'linha-corrente' : 'linha-capital');

    row.innerHTML = `
        <td>${rotuloTipo}</td>
        <td><div class="editable meta-desembolso" contenteditable="true" data-placeholder="Meta">${metaTexto}</div></td>
        <td><input type="text" class="money-mask" placeholder="0,00" value="${mesesValores[0] || ''}"></td>
        <td><input type="text" class="money-mask" placeholder="0,00" value="${mesesValores[1] || ''}"></td>
        <td><input type="text" class="money-mask" placeholder="0,00" value="${mesesValores[2] || ''}"></td>
        <td><input type="text" class="money-mask" placeholder="0,00" value="${mesesValores[3] || ''}"></td>
        <td><input type="text" class="money-mask" placeholder="0,00" value="${mesesValores[4] || ''}"></td>
        <td><input type="text" class="money-mask" placeholder="0,00" value="${mesesValores[5] || ''}"></td>
        <td class="no-print coluna-acoes">
            <button type="button" class="btn-remove" onclick="removeLinhaUnicaDesembolso(this)">×</button>
        </td>
    `;

    tbody.appendChild(row);

    if (!dadosLinha) {
        salvarFormularioAuto();
    }
}

function removeLinhaUnicaDesembolso(button) {
    const row = button.closest('tr');
    if (row) {
        row.remove();
        salvarFormularioAuto();
    }
}

// ============================================================
// 5. DICIONÁRIO DE CÓDIGOS DE DESPESAS (FDID) E MODAL
// ============================================================
const DESCRICOES_CODIGOS_CORRENTES = {
    '33390.04.00': 'Contratação por Tempo Determinado',
    '33390.14.00': 'Diárias - Pessoal Civil',
    '33390.18.00': 'Auxílio-Fin. a Estudantes',
    '33390.30.00': 'Material de Consumo',
    '33390.31.00': 'Premiações Culturais, Artísticas, Científicas e Outras',
    '33390.32.00': 'Material, Bem ou Serv. para Distribuição Gratuita',
    '33390.33.00': 'Passagens e Despesas de Locomoção',
    '33390.35.00': 'Serviços de Consultoria',
    '33390.36.00': 'Outros Serviços de Terceiros - Pessoa Física',
    '33390.37.00': 'Locação de Mão-de-Obra',
    '33390.38.00': 'Arrendamento Mercantil',
    '33390.39.00': 'Outros Serviços de Terceiros - Pessoa Jurídica',
    '33390.47.00': 'Obrigações Tributárias e Contributivas',
    '33390.48.00': 'Outros Auxílios Financeiros a Pessoas Físicas',
    '33390.49.00': 'Auxílio-Transporte',
    '33390.91.00': 'Sentenças Judiciais',
    '33390.93.00': 'Indenizações e Restituições',
    '33390.95.00': 'Indenizações de Danos'
};

const DESCRICOES_CODIGOS_CAPITAL = {
    '4422.51.00': 'Obras e Instalações',
    '4422.52.00': 'Equipamentos e Material Permanente'
};

let inputCodigoAtivo = null;

function criarModalCodigosDOM() {
    if (document.getElementById('modal-escolha-codigos')) return;

    const modalDiv = document.createElement('div');
    modalDiv.id = 'modal-escolha-codigos';
    modalDiv.className = 'modal-codigos-overlay no-print';
    modalDiv.style.cssText = 'display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background-color: rgba(0, 0, 0, 0.5); z-index: 9999; justify-content: center; align-items: center;';

    modalDiv.innerHTML = `
        <div class="modal-codigos-content" style="background: #fff; padding: 20px; border-radius: 8px; width: 480px; max-width: 90%; box-shadow: 0 4px 15px rgba(0,0,0,0.2); font-family: sans-serif;">
            <h3 id="titulo-modal-codigos" style="margin-top: 0; font-size: 16px; color: #333; border-bottom: 2px solid #007bff; padding-bottom: 8px;">Selecione o Código Válido</h3>
            <div id="lista-opcoes-codigos" style="display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto; margin: 15px 0; padding-right: 5px;"></div>
            <button type="button" onclick="fecharModalCodigos()" style="background: #dc3545; color: white; border: none; padding: 8px 15px; border-radius: 4px; cursor: pointer; float: right; font-size: 13px;">Cancelar</button>
            <div style="clear: both;"></div>
        </div>
    `;
    document.body.appendChild(modalDiv);
}

function abrirModalCodigos(inputEl) {
    inputCodigoAtivo = inputEl;
    const row = inputEl.closest('tr');
    if (!row) return;

    const ehCorrente = row.classList.contains('linha-corrente');
    const tit = document.getElementById('titulo-modal-codigos');
    const container = document.getElementById('lista-opcoes-codigos');
    container.innerHTML = '';

    const mapa = ehCorrente ? DESCRICOES_CODIGOS_CORRENTES : DESCRICOES_CODIGOS_CAPITAL;
    tit.innerText = ehCorrente ? 'Selecione o Código de Despesa Corrente:' : 'Selecione o Código de Despesa de Capital:';

    Object.keys(mapa).forEach(cod => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = 'background: #f8f9fa; border: 1px solid #ced4da; padding: 10px 12px; text-align: left; border-radius: 4px; cursor: pointer; font-size: 13px; color: #333; display: flex; flex-direction: column; gap: 2px;';
        btn.innerHTML = `<span style="font-weight: bold; font-size: 14px; color: #0056b3;">${cod}</span><span style="font-size: 12px; color: #666;">${mapa[cod]}</span>`;
        btn.onclick = () => {
            if (inputCodigoAtivo) {
                inputCodigoAtivo.value = cod;
                calcularTotaisTabelaDespesas();
                salvarFormularioAuto();
            }
            fecharModalCodigos();
        };
        container.appendChild(btn);
    });

    document.getElementById('modal-escolha-codigos').style.display = 'flex';
}

function fecharModalCodigos() {
    const modal = document.getElementById('modal-escolha-codigos');
    if (modal) modal.style.display = 'none';
    inputCodigoAtivo = null;
}

// ============================================================
// 6. TABELA 5 - DETALHAMENTO DAS DESPESAS (ANEXO 2)
// ============================================================
function addLinhaUnica(tipo) {
    const tableBody = document.querySelector('#tabela-despesas-unica tbody');
    if (!tableBody) return;

    const newRow = document.createElement('tr');
    newRow.classList.add(tipo === 'corrente' ? 'linha-corrente' : 'linha-capital');

    newRow.innerHTML = `
        <td><input type="text" class="input-codigo-despesa" placeholder="00000.00.00" readonly style="cursor: pointer; background-color: #fff;" title="Clique para selecionar o código"></td>
        <td><div class="editable" contenteditable="true" data-placeholder="Descrição da despesa"></div></td>
        <td><input type="text" placeholder="Unid"></td>
        <td><input type="text" class="width-day" placeholder="Qtd"></td>
        <td><input type="text" class="money-input-despesa" placeholder="0,00" readonly></td>
        <td><input type="text" class="money-input-despesa valor-conced" placeholder="0,00"></td>
        <td><input type="text" class="money-input-despesa valor-propon" placeholder="0,00"></td>
        <td class="no-print coluna-acoes">
            <button type="button" class="btn-remove" onclick="removeLinhaDespesa(this)">×</button>
        </td>
    `;

    tableBody.appendChild(newRow);

    newRow.querySelectorAll('input, .editable').forEach(el => {
        el.addEventListener('input', function () {
            if (this.classList.contains('money-input-despesa')) maskMoney(this);
            calcularTotaisTabelaDespesas();
        });
    });

    salvarFormularioAuto();
}

document.addEventListener('click', function (event) {
    if (event.target.classList.contains('input-codigo-despesa')) {
        abrirModalCodigos(event.target);
    }
});

function removeLinhaDespesa(button) {
    const row = button.closest('tr');
    if (row) {
        row.remove();
        calcularTotaisTabelaDespesas();
        salvarFormularioAuto();
    }
}

function calcularTotaisTabelaDespesas() {
    const parseValor = (val) => {
        if (!val) return 0;
        return parseFloat(val.replace(/\./g, '').replace(',', '.')) || 0;
    };

    const formatarMoeda = (valor) => valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    let totCorrenteConced = 0, totCorrentePropon = 0;
    let totCapitalConced = 0, totCapitalPropon = 0;

    document.querySelectorAll('#tabela-despesas-unica tbody tr').forEach(row => {
        const vConced = parseValor(row.querySelector('.valor-conced')?.value);
        const vPropon = parseValor(row.querySelector('.valor-propon')?.value);
        const inputTotalLinha = row.children[4]?.querySelector('input');

        if (inputTotalLinha) inputTotalLinha.value = formatarMoeda(vConced + vPropon);

        if (row.classList.contains('linha-corrente')) {
            totCorrenteConced += vConced;
            totCorrentePropon += vPropon;
        } else if (row.classList.contains('linha-capital')) {
            totCapitalConced += vConced;
            totCapitalPropon += vPropon;
        }
    });

    const totCorrenteGeral = totCorrenteConced + totCorrentePropon;
    if (document.getElementById('total-corrente-geral')) document.getElementById('total-corrente-geral').value = formatarMoeda(totCorrenteGeral);
    if (document.getElementById('total-corrente-conced')) document.getElementById('total-corrente-conced').value = formatarMoeda(totCorrenteConced);
    if (document.getElementById('total-corrente-propon')) document.getElementById('total-corrente-propon').value = formatarMoeda(totCorrentePropon);

    const totCapitalGeral = totCapitalConced + totCapitalPropon;
    if (document.getElementById('total-capital-geral')) document.getElementById('total-capital-geral').value = formatarMoeda(totCapitalGeral);
    if (document.getElementById('total-capital-conced')) document.getElementById('total-capital-conced').value = formatarMoeda(totCapitalConced);
    if (document.getElementById('total-capital-propon')) document.getElementById('total-capital-propon').value = formatarMoeda(totCapitalPropon);

    if (document.getElementById('total-projeto-geral')) document.getElementById('total-projeto-geral').value = formatarMoeda(totCorrenteGeral + totCapitalGeral);
    if (document.getElementById('total-projeto-conced')) document.getElementById('total-projeto-conced').value = formatarMoeda(totCorrenteConced + totCapitalConced);
    if (document.getElementById('total-projeto-propon')) document.getElementById('total-projeto-propon').value = formatarMoeda(totCorrentePropon + totCapitalPropon);
}

window.addEventListener('DOMContentLoaded', function () {
    criarModalCodigosDOM();
    carregarFormularioAuto();
});

// ============================================================
// 7. MOTOR DE MÚLTIPLOS ANEXOS 3 EMPILHADOS (POR BLOCO)
// ============================================================
(function () {
    const getPrestacaoId = () => document.getElementById('tr_prestacao_id')?.value || '';

    function getStorageKeyTR(itemKey) {
        const prestId = getPrestacaoId();
        return itemKey && itemKey !== 'novo'
            ? `TermoReferenciaFDID_p${prestId}_item${itemKey}`
            : `TermoReferenciaFDID_p${prestId}_rascunho`;
    }

    function parseTRFloat(str) {
        if (!str) return 0;
        const num = parseFloat(str.replace(/\./g, '').replace(',', '.'));
        return isNaN(num) ? 0 : num;
    }

    function formatTRMoney(num) {
        return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function ajustarAlturaTR(el) {
        el.style.height = 'auto';
        el.style.height = (el.scrollHeight > 20 ? el.scrollHeight : 20) + 'px';
    }

    function calcularValoresItemTR(container) {
        if (!container) return;

        const valContra = parseTRFloat(container.querySelector('.currency-contrapartida')?.value);
        const valFdid = parseTRFloat(container.querySelector('.currency-fdid')?.value);
        const totalItem = valContra + valFdid;

        const inputTotal = container.querySelector('.currency-total');
        const subC1 = container.querySelector('.subtotal-c1');
        const subFdid = container.querySelector('.subtotal-fdid');
        const subGeral = container.querySelector('.subtotal-geral');

        if (inputTotal) inputTotal.value = formatTRMoney(totalItem);
        if (subC1) subC1.value = formatTRMoney(valContra);
        if (subFdid) subFdid.value = formatTRMoney(valFdid);
        if (subGeral) subGeral.value = formatTRMoney(totalItem);
    }

    function calcularMediaTR(container) {
        if (!container) return;

        const blocoPai = container.closest('.bloco-anexo-3');
        const itemKey = blocoPai?.dataset.itemId || 'novo';
        const inputsCotacao = container.querySelectorAll('.currency-cotacao');
        const inputMedia = container.querySelector('.currency-media');
        if (!inputMedia) return;

        let soma = 0;
        let validas = 0;
        inputsCotacao.forEach((inp, idx) => {
            const v = parseTRFloat(inp.value);
            if (v > 0) {
                soma += v;
                validas++;
            }
            if (itemKey !== 'novo' && v > 0) {
                const inputGaveta = document.getElementById(`valor_${itemKey}_cotacao_${idx + 1}`);
                if (inputGaveta) inputGaveta.value = v.toFixed(2);
            }
        });

        inputMedia.value = validas > 0 ? formatTRMoney(soma / validas) : '0,00';
    }

    function capturarEstadoTR(container) {
        if (!container) return null;
        return {
            inputs: Array.from(container.querySelectorAll('input')).map(i => i.value),
            textareas: Array.from(container.querySelectorAll('textarea')).map(t => t.value)
        };
    }

    function aplicarEstadoTR(container, dados) {
        if (!container || !dados) return;

        const inputs = container.querySelectorAll('input');
        const textareas = container.querySelectorAll('textarea');

        if (Array.isArray(dados.inputs)) {
            dados.inputs.forEach((val, idx) => { if (inputs[idx]) inputs[idx].value = val; });
        }
        if (Array.isArray(dados.textareas)) {
            dados.textareas.forEach((val, idx) => {
                if (textareas[idx]) {
                    textareas[idx].value = val;
                    ajustarAlturaTR(textareas[idx]);
                }
            });
        }
        calcularValoresItemTR(container);
        calcularMediaTR(container);
    }

    function salvarTermoReferenciaAuto(container) {
        const blocoPai = container.closest('.bloco-anexo-3');
        const itemKey = blocoPai?.dataset.itemId || 'novo';
        const estado = capturarEstadoTR(container);
        if (!estado) return;
        localStorage.setItem(getStorageKeyTR(itemKey), JSON.stringify(estado));
    }

    function inicializarTodosBlocosTR() {
        document.querySelectorAll('.bloco-anexo-3').forEach((bloco) => {
            const itemKey = bloco.dataset.itemId || 'novo';
            const container = bloco.querySelector('.folha-termo-referencia');
            if (!container) return;

            container.querySelectorAll('textarea.auto-grow').forEach(ajustarAlturaTR);

            const jsonBanco = bloco.querySelector('.tr-json-banco')?.value;
            if (jsonBanco) {
                try {
                    const parsed = JSON.parse(jsonBanco);
                    if (parsed && Array.isArray(parsed.inputs)) {
                        aplicarEstadoTR(container, parsed);
                        return;
                    }
                } catch (_) {
                    const primeiroTextarea = container.querySelector('textarea');
                    if (primeiroTextarea && !primeiroTextarea.value) {
                        primeiroTextarea.value = jsonBanco;
                        ajustarAlturaTR(primeiroTextarea);
                    }
                }
            }

            const salvo = localStorage.getItem(getStorageKeyTR(itemKey));
            if (salvo) {
                try {
                    aplicarEstadoTR(container, JSON.parse(salvo));
                } catch (e) {
                    console.error('Erro ao carregar Termo de Referência:', e);
                }
            }
        });
    }

    // Salva um bloco específico de Anexo 3 no MySQL (novo ou já existente)
    window.salvarTermoReferenciaBloco = async function (itemKey, btnSalvar) {
        const bloco = document.querySelector(`.bloco-anexo-3[data-item-id="${itemKey}"]`);
        const container = bloco?.querySelector('.folha-termo-referencia');
        const prestacaoId = getPrestacaoId();
        if (!container || !prestacaoId) return;

        const itemIdAtual = itemKey === 'novo' ? '' : itemKey;
        const tituloBem = container.querySelector('textarea')?.value.trim() || '';
        const valFdid = parseTRFloat(container.querySelector('.currency-fdid')?.value);
        const valTotal = parseTRFloat(container.querySelector('.currency-total')?.value);
        const valorBruto = valFdid > 0 ? valFdid : valTotal;

        if (!tituloBem) {
            alert('Preencha o campo 1.1 (Bens / Serviços) do Anexo 3 antes de salvar.');
            container.querySelector('textarea')?.focus();
            return;
        }

        if (valorBruto <= 0) {
            alert('Preencha o valor em 1.1.2 (Recursos FDID) antes de salvar.');
            container.querySelector('.currency-fdid')?.focus();
            return;
        }

        const empresa1 = container.querySelector('.budget-table tbody tr:nth-child(1) td:nth-child(2) input')?.value.trim() || '';
        const cnpj1 = container.querySelector('.budget-table tbody tr:nth-child(1) td:nth-child(3) input')?.value.trim() || '';

        const estadoCompleto = capturarEstadoTR(container);
        const payload = {
            item_id: itemIdAtual,
            categoria_manual: 'EQUIPAMENTO',
            credor_nome: empresa1 || tituloBem.substring(0, 80),
            credor_cpf_cnpj: cnpj1 || '00000000000000',
            tipo_documento: 'NF',
            numero_documento: 'TR-ANEXO-3',
            quantidade_executada: 1,
            valor_bruto: valorBruto.toFixed(2),
            descricao_detalhada: JSON.stringify({
                titulo: tituloBem,
                ...estadoCompleto
            })
        };

        const textoOriginal = btnSalvar ? btnSalvar.innerHTML : '';
        if (btnSalvar) {
            btnSalvar.disabled = true;
            btnSalvar.textContent = 'Salvando...';
        }

        try {
            const resp = await fetch(`/osc/prestacao/${prestacaoId}/despesa/salvar`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await resp.json();

            if (!resp.ok || !data.sucesso) {
                alert(data.mensagem || 'Não foi possível salvar o Termo de Referência.');
                return;
            }

            if (!itemIdAtual && data.itemId) {
                localStorage.setItem(`TermoReferenciaFDID_p${prestacaoId}_item${data.itemId}`, JSON.stringify(estadoCompleto));
                localStorage.removeItem(`TermoReferenciaFDID_p${prestacaoId}_rascunho`);
                window.location.href = `/osc/prestacao/${prestacaoId}/despesas#bloco-item-${data.itemId}`;
                return;
            }

            alert('Termo de Referência (Anexo 3) atualizado com sucesso!');
            window.location.reload();
        } catch (err) {
            console.error('Erro ao salvar Anexo 3:', err);
            alert('Falha de comunicação ao salvar o Termo de Referência.');
        } finally {
            if (btnSalvar) {
                btnSalvar.disabled = false;
                btnSalvar.innerHTML = textoOriginal;
            }
        }
    };

    window.alternarVisibilidadeAnexo2 = function () {
        const folha2 = document.getElementById('folha-anexo-2');
        const btn = document.getElementById('btn-toggle-anexo-2');
        if (!folha2 || !btn) return;

        const oculto = window.getComputedStyle(folha2).display === 'none';
        folha2.style.setProperty('display', oculto ? 'block' : 'none', 'important');
        btn.textContent = oculto ? '▲ Recolher Anexo 2 (Plano de Trabalho)' : '▼ Expandir Anexo 2 (Plano de Trabalho)';
    };

    window.alternarVisibilidadeBlocoTR = function (itemKey) {
        const corpo = document.getElementById(`corpo-tr-${itemKey}`);
        const btn = document.getElementById(`btn-toggle-tr-${itemKey}`);
        if (!corpo || !btn) return;

        const oculto = window.getComputedStyle(corpo).display === 'none';
        corpo.style.setProperty('display', oculto ? 'block' : 'none', 'important');
        btn.textContent = oculto ? '▲ Recolher Anexo 3' : '▼ Expandir Anexo 3';

        if (oculto) {
            corpo.querySelectorAll('textarea.auto-grow').forEach(ajustarAlturaTR);
        }
    };

    window.excluirItemAnexo3 = async function (itemId, titulo) {
        const prestacaoId = getPrestacaoId();
        if (!itemId || !prestacaoId) return;

        const confirmar = confirm(`Deseja realmente excluir "${titulo}" e todos os documentos anexados a ele?`);
        if (!confirmar) return;

        try {
            const resp = await fetch(`/osc/despesa/${itemId}`, { method: 'DELETE' });
            const data = await resp.json();

            if (!resp.ok || !data.sucesso) {
                alert(data.mensagem || 'Não foi possível excluir o item.');
                return;
            }

            localStorage.removeItem(`TermoReferenciaFDID_p${prestacaoId}_item${itemId}`);
            window.location.href = `/osc/prestacao/${prestacaoId}/despesas`;
        } catch (err) {
            console.error('Erro ao excluir item:', err);
            alert('Falha de comunicação ao excluir o item.');
        }
    };

    document.addEventListener('input', function (event) {
        const target = event.target;
        const container = target.closest('.folha-termo-referencia');
        if (!container) return;

        if (target.tagName === 'TEXTAREA' && target.classList.contains('auto-grow')) {
            ajustarAlturaTR(target);
        }

        if (target.classList.contains('currency-contrapartida') || target.classList.contains('currency-fdid')) {
            maskMoney(target);
            calcularValoresItemTR(container);
        }

        if (target.classList.contains('currency-cotacao')) {
            maskMoney(target);
            calcularMediaTR(container);
        }

        salvarTermoReferenciaAuto(container);
    });

    window.addEventListener('DOMContentLoaded', inicializarTodosBlocosTR);
})();