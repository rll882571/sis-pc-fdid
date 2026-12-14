/**
 * SISPC-FDID | Upload Dedicado por Gaveta (Suporte a Múltiplos Anexos 3 Empilhados)
 */

const UploadValidacao = {
  TAMANHO_MAXIMO_BYTES: 10 * 1024 * 1024, // 10 MB
  EXTENSOES_PERMITIDAS: ['pdf', 'png', 'jpg', 'jpeg'],

  init() {
    this.vincularBotoesUpload();
  },

  /**
   * Aciona o seletor de ficheiro oculto correspondente ao item e gaveta clicados
   */
  abrirSeletor(itemId, tipoAnexo) {
    if (!itemId) {
      alert('Salve este Termo de Referência (Anexo 3) primeiro clicando no botão verde logo abaixo.');
      return;
    }
    const inputFile = document.getElementById(`file_${itemId}_${tipoAnexo}`);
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
        const itemId = input.dataset.itemId;

        if (!itemId) {
          alert('Salve o Termo de Referência (Anexo 3) primeiro antes de anexar os comprovantes.');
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
          dataValidadeCertidao = document.getElementById(`validade_${itemId}_${tipoAnexo}`)?.value || '';
          const dataPagamento = document.getElementById(`data_pagamento_${itemId}`)?.value || '';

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
          valorCotacao = document.getElementById(`valor_${itemId}_${tipoAnexo}`)?.value || '';
          fornecedorCotacao = document.getElementById(`fornecedor_${itemId}_${tipoAnexo}`)?.value || '';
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

    try {
      const resposta = await fetch(`/osc/despesa/${itemId}/upload`, {
        method: 'POST',
        body: formData
      });

      const resultado = await resposta.json();

      if (!resposta.ok || !resultado.sucesso) {
        alert(resultado.mensagem || 'Erro ao anexar documento.');
        return;
      }

      const checkIcon = document.getElementById(`check_${itemId}_${tipoAnexo}`);
      const nomeArquivoEl = document.getElementById(`nome_${itemId}_${tipoAnexo}`);

      if (checkIcon) {
        checkIcon.className = 'badge-doc badge-ok';
        checkIcon.textContent = '✓';
      }

      if (nomeArquivoEl) {
        nomeArquivoEl.textContent = arquivo.name;
      }

      if (resultado.statusChecklist) {
        this.atualizarBarraProgressoDespesa(itemId, resultado.statusChecklist);
      }
    } catch (error) {
      console.error('[UploadValidacao] Erro no upload:', error);
      alert('Falha de comunicação ao enviar o ficheiro.');
    }
  },

  atualizarBarraProgressoDespesa(itemId, status) {
    let etapasConcluidas = 0;
    if (status.qtdCotacoes >= 3) etapasConcluidas++;
    if (status.temNotaFiscal) etapasConcluidas++;
    if (status.temComprovante) etapasConcluidas++;
    if (status.certidoesCompletas) etapasConcluidas++;

    const percentual = Math.round((etapasConcluidas / 4) * 100);
    const barra = document.getElementById(`barra_progresso_${itemId}`);
    const texto = document.getElementById(`texto_progresso_${itemId}`);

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