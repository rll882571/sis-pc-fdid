/**
 * SISPC-FDID | Upload Dedicado por Gaveta e Validação Pré-Envio
 * - Gerencia os botões individuais de Upload (Cotação 1, Cotação 2, Cotação 3, NF, Comprovante, 5 Certidões, Fotos)
 * - Valida tamanho máximo (10MB) e extensões permitidas (.pdf, .png, .jpg, .jpeg)
 * - Valida validade das certidões negativas frente à data de pagamento
 */

const UploadValidacao = {
  TAMANHO_MAXIMO_BYTES: 10 * 1024 * 1024, // 10 MB
  EXTENSOES_PERMITIDAS: ['pdf', 'png', 'jpg', 'jpeg'],

  init() {
    this.vincularBotoesUpload();
  },

  /**
   * Aciona o seletor de ficheiro oculto correspondente à gaveta clicada
   */
  abrirSeletor(tipoAnexo) {
    const inputFile = document.getElementById(`file_${tipoAnexo}`);
    if (inputFile) {
      inputFile.click();
    }
  },

  /**
   * Vincula o evento change de cada input[type="file"] dedicado
   */
  vincularBotoesUpload() {
    const inputsArquivo = document.querySelectorAll('.input-anexo-dedicado');

    inputsArquivo.forEach((input) => {
      input.addEventListener('change', async (event) => {
        const arquivo = event.target.files[0];
        if (!arquivo) return;

        const tipoAnexo = input.dataset.tipoAnexo;
        const itemId = document.getElementById('item_id')?.value;

        if (!itemId) {
          alert('Salve os dados principais da despesa primeiro antes de anexar os comprovantes.');
          input.value = '';
          return;
        }

        // 1. Validação de extensão e tamanho
        const validacaoArquivo = this.validarArquivoLocal(arquivo);
        if (!validacaoArquivo.valido) {
          alert(validacaoArquivo.erro);
          input.value = '';
          return;
        }

        // 2. Validação extra se for certidão negativa (exige data de validade)
        const tiposCertidao = [
          'certidao_federal',
          'certidao_estadual',
          'certidao_municipal',
          'certidao_fgts',
          'certidao_cndt'
        ];

        let dataValidadeCertidao = '';
        if (tiposCertidao.includes(tipoAnexo)) {
          dataValidadeCertidao = document.getElementById(`validade_${tipoAnexo}`)?.value || '';
          const dataPagamento = document.getElementById('data_pagamento')?.value || '';

          if (!dataValidadeCertidao) {
            alert('Informe a data de validade da certidão antes de anexar o ficheiro.');
            input.value = '';
            return;
          }

          if (dataPagamento && new Date(dataValidadeCertidao) < new Date(dataPagamento)) {
            alert(`Certidão vencida na data do pagamento (${dataPagamento}). Anexe uma certidão válida.`);
            input.value = '';
            return;
          }
        }

        // 3. Dados extras se for Cotação 1, 2 ou 3
        let valorCotacao = '';
        let fornecedorCotacao = '';
        if (['cotacao_1', 'cotacao_2', 'cotacao_3'].includes(tipoAnexo)) {
          valorCotacao = document.getElementById(`valor_${tipoAnexo}`)?.value || '';
          fornecedorCotacao = document.getElementById(`fornecedor_${tipoAnexo}`)?.value || '';
        }

        await this.enviarParaServidor({
          itemId,
          tipoAnexo,
          arquivo,
          valorCotacao,
          fornecedorCotacao,
          dataValidadeCertidao
        });

        input.value = '';
      });
    });
  },

  /**
   * Valida extensão e limite de 10 MB no navegador
   */
  validarArquivoLocal(arquivo) {
    const partes = arquivo.name.split('.');
    const extensao = partes.length > 1 ? partes.pop().toLowerCase() : '';

    if (!this.EXTENSOES_PERMITIDAS.includes(extensao)) {
      return {
        valido: false,
        erro: 'Formato inválido. Utilize apenas ficheiros .pdf, .png, .jpg ou .jpeg.'
      };
    }

    if (arquivo.size > this.TAMANHO_MAXIMO_BYTES) {
      return {
        valido: false,
        erro: 'O ficheiro ultrapassa o limite máximo permitido de 10 MB.'
      };
    }

    return { valido: true };
  },

  /**
   * Envia o ficheiro via Fetch API (FormData) e atualiza visualmente a gaveta
   */
  async enviarParaServidor({
    itemId,
    tipoAnexo,
    arquivo,
    valorCotacao,
    fornecedorCotacao,
    dataValidadeCertidao
  }) {
    const formData = new FormData();
    formData.append('arquivo', arquivo);
    formData.append('tipo_anexo', tipoAnexo);
    if (valorCotacao) formData.append('valor_cotacao', valorCotacao);
    if (fornecedorCotacao) formData.append('fornecedor_cotacao', fornecedorCotacao);
    if (dataValidadeCertidao) formData.append('data_validade_certidao', dataValidadeCertidao);

    const statusSpan = document.getElementById(`status_${tipoAnexo}`);
    if (statusSpan) {
      statusSpan.textContent = 'A enviar...';
    }

    try {
      const resposta = await fetch(`/osc/despesa/${itemId}/upload`, {
        method: 'POST',
        body: formData
      });

      const resultado = await resposta.json();

      if (!resposta.ok || !resultado.sucesso) {
        alert(resultado.mensagem || 'Erro ao anexar documento.');
        if (statusSpan) statusSpan.textContent = 'Pendente';
        return;
      }

      // Atualiza visualmente a linha da gaveta para Concluído (Verde)
      const checkIcon = document.getElementById(`check_${tipoAnexo}`);
      const nomeArquivoEl = document.getElementById(`nome_${tipoAnexo}`);

      if (checkIcon) {
        checkIcon.className = 'badge-doc badge-ok';
        checkIcon.textContent = '✓';
      }

      if (nomeArquivoEl) {
        nomeArquivoEl.textContent = arquivo.name;
      }

      if (statusSpan) {
        statusSpan.textContent = 'Anexado';
      }

      // Atualiza barra de progresso da despesa se o servidor retornar o checklist
      if (resultado.statusChecklist) {
        this.atualizarBarraProgressoDespesa(resultado.statusChecklist);
      }
    } catch (error) {
      console.error('[UploadValidacao] Erro no upload:', error);
      alert('Falha de comunicação ao enviar o ficheiro.');
    }
  },

  /**
   * Atualiza o painel lateral de progresso da despesa atual
   */
  atualizarBarraProgressoDespesa(status) {
    let etapasConcluidas = 0;
    if (status.qtdCotacoes >= 3) etapasConcluidas++;
    if (status.temNotaFiscal) etapasConcluidas++;
    if (status.temComprovante) etapasConcluidas++;
    if (status.certidoesCompletas) etapasConcluidas++;

    const percentual = Math.round((etapasConcluidas / 4) * 100);
    const barra = document.getElementById('barra_progresso_despesa');
    const texto = document.getElementById('texto_progresso_despesa');

    if (barra) barra.style.width = `${percentual}%`;
    if (texto) {
      texto.textContent = percentual === 100
        ? '100% Completo - Pronto para envio'
        : `${percentual}% Concluído - Anexe os documentos pendentes`;
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  UploadValidacao.init();
});