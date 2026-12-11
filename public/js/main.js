/**
 * SISPC-FDID | Scripts Globais de Interface, Auditoria NATEC e Diligências
 * - Alternância das chaves Verde/Vermelho (Aprovado / Glosado) no painel do NATEC
 * - Envio de mensagens no envelope de diligência por item
 * - Submissão do formulário principal da despesa via AJAX
 * - Envio oficial da Prestação de Contas para o FDID/MPCE
 */

const SispcApp = {
  init() {
    this.vincularFormDespesa();
    this.vincularChavesAuditoriaNatec();
  },

  /**
   * Salva os dados cadastrais/fiscais da despesa e libera o ID para os uploads individuais
   */
  vincularFormDespesa() {
    const form = document.getElementById('form_dados_despesa');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const prestacaoId = form.dataset.prestacaoId;
      const formData = new FormData(form);
      const payload = Object.fromEntries(formData.entries());
      payload.fornecedor_mei = document.getElementById('fornecedor_mei')?.checked || false;

      try {
        const resposta = await fetch(`/osc/prestacao/${prestacaoId}/despesa/salvar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const resultado = await resposta.json();

        if (!resposta.ok || !resultado.sucesso) {
          alert(resultado.mensagem || 'Não foi possível salvar os dados da despesa.');
          return;
        }

        // Preenche o campo oculto item_id para habilitar os botões de upload imediato
        const inputItemId = document.getElementById('item_id');
        if (inputItemId && resultado.itemId) {
          inputItemId.value = resultado.itemId;
        }

        alert('Dados da despesa salvos! Agora pode anexar os comprovantes nas gavetas abaixo.');
      } catch (error) {
        console.error('[SispcApp.vincularFormDespesa] Erro:', error);
        alert('Erro de ligação ao salvar a despesa.');
      }
    });
  },

  /**
   * Gerencia o toggle Verde (APROVADO) / Vermelho (GLOSADO) na tabela do NATEC
   */
  vincularChavesAuditoriaNatec() {
    const switches = document.querySelectorAll('.toggle-auditoria-item');

    switches.forEach((toggle) => {
      toggle.addEventListener('change', async (e) => {
        const itemId = toggle.dataset.itemId;
        const valorItem = parseFloat(toggle.dataset.valorItem || '0');
        const aprovado = toggle.checked;

        let statusAuditoria = aprovado ? 'APROVADO' : 'GLOSADO';
        let motivoGlosa = '';
        let valorGlosado = 0;

        if (!aprovado) {
          motivoGlosa = prompt('Informe o motivo técnico da glosa / pendência neste item:');
          if (!motivoGlosa || motivoGlosa.trim() === '') {
            // Reverte a chave para verde se o analista cancelar o motivo
            toggle.checked = true;
            return;
          }
          valorGlosado = valorItem;
        }

        try {
          const resposta = await fetch(`/natec/auditoria/item/${itemId}/status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status_auditoria: statusAuditoria,
              valor_glosado: valorGlosado,
              motivo_glosa: motivoGlosa
            })
          });

          const resultado = await resposta.json();

          if (!resposta.ok || !resultado.sucesso) {
            alert(resultado.mensagem || 'Erro ao atualizar status do item.');
            toggle.checked = !aprovado;
            return;
          }

          // Atualiza visualmente a linha da tabela e o rótulo da chave
          const linha = document.getElementById(`linha_item_${itemId}`);
          const labelStatus = document.getElementById(`label_status_${itemId}`);

          if (linha) {
            linha.classList.toggle('linha-aprovada', aprovado);
            linha.classList.toggle('linha-glosada', !aprovado);
          }

          if (labelStatus) {
            labelStatus.textContent = aprovado ? 'APROVADO' : 'GLOSADO';
            labelStatus.style.color = aprovado ? '#116944' : '#b91c1c';
          }
        } catch (error) {
          console.error('[SispcApp.vincularChavesAuditoriaNatec] Erro:', error);
          toggle.checked = !aprovado;
        }
      });
    });
  },

  /**
   * Envia uma nova mensagem no chat de diligência (ícone do envelope)
   */
  async registrarMensagemDiligencia(itemId, tipo = 'DILIGENCIA') {
    const textarea = document.getElementById('texto_nova_diligencia');
    if (!textarea || !textarea.value.trim()) {
      alert('Escreva a mensagem antes de enviar.');
      return;
    }

    try {
      const resposta = await fetch(`/natec/auditoria/item/${itemId}/mensagem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texto: textarea.value.trim(),
          tipo
        })
      });

      const resultado = await resposta.json();
      if (!resposta.ok || !resultado.sucesso) {
        alert(resultado.mensagem || 'Erro ao registrar mensagem.');
        return;
      }

      window.location.reload();
    } catch (error) {
      console.error('[SispcApp.registrarMensagemDiligencia] Erro:', error);
      alert('Erro ao enviar mensagem.');
    }
  },

  /**
   * Submete a Prestação de Contas da OSC ao FDID/MPCE após validar pendências
   */
  async submeterPrestacaoFDID(prestacaoId) {
    const confirmar = confirm(
      'Confirma o envio oficial desta Prestação de Contas para análise técnica do FDID/MPCE?'
    );
    if (!confirmar) return;

    try {
      const resposta = await fetch(`/osc/prestacao/${prestacaoId}/enviar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });

      const resultado = await resposta.json();

      if (!resposta.ok || !resultado.sucesso) {
        const lista = resultado.pendencias ? `\n\n- ${resultado.pendencias.join('\n- ')}` : '';
        alert(`${resultado.mensagem}${lista}`);
        return;
      }

      alert(resultado.mensagem);
      window.location.href = '/osc/dashboard';
    } catch (error) {
      console.error('[SispcApp.submeterPrestacaoFDID] Erro:', error);
      alert('Erro ao submeter prestação de contas.');
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  SispcApp.init();
});