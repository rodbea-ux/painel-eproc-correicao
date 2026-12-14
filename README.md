# Painel da Unidade - eproc - Correição

Extensão do Google Chrome usada pela Corregedoria-Geral da Justiça do TJPR nas correições. Lê, **somente para consulta**, telas do eproc já abertas com o login do próprio usuário e monta, no navegador, o painel da unidade e o relatório correicional (determinações e recomendações).

**Versão atual: 1.0.36** (14/12/2026)

## Segurança e dados

- Somente leitura: faz consultas e pesquisas no eproc; não movimenta processos, não altera regras nem envia formulários de alteração.
- Usa a sessão do eproc já aberta pelo usuário: não pede nem guarda senha.
- Os dados coletados ficam apenas no navegador de quem fez a coleta. Nada é enviado a servidor.
- Única conexão fora do eproc: ao abrir o painel, a extensão lê o arquivo público [`versao.json`](versao.json) deste repositório para avisar quando houver versão nova. Nenhum dado é enviado nessa leitura.

## Como instalar (primeira vez)

1. Baixe a extensão: [**painel-eproc-correicao-main.zip**](https://github.com/rodbea-ux/painel-eproc-correicao/archive/refs/heads/main.zip) (ou botão verde **Code → Download ZIP** nesta página).
2. Descompacte o arquivo numa **pasta fixa**, por exemplo `Documentos\Painel-Correicao`. Não apague nem mova essa pasta depois: o Chrome usa a extensão a partir dela.
3. No Chrome, abra `chrome://extensions`, ligue o **Modo do desenvolvedor** (canto superior direito) e clique em **Carregar sem compactação**.
4. Selecione a pasta **`extensao`** que está dentro da pasta descompactada (`painel-eproc-correicao-main\extensao`).
5. Abra o eproc: aparecem, no canto inferior direito, os botões **Nova coleta** e **Abrir último relatório**, com a etiqueta **Correição**.

## Como atualizar

Quando o painel mostrar o aviso **“Nova versão disponível”**:

1. Clique em **Baixar a nova versão** (ou use o link do item 1 acima).
2. Descompacte e **copie o conteúdo da pasta `extensao` por cima da pasta usada na instalação**, substituindo os arquivos.
3. Em `chrome://extensions`, clique no botão de **recarregar (↻)** da extensão.
4. Atualize (F5) as abas do eproc que estiverem abertas.

Mantendo a mesma pasta, as coletas e as configurações guardadas no navegador continuam.

## Novidades da versão 1.0.36

- A recomendação “Precatórios e RPV sem localizador próprio” ficou resumida: “Recomenda-se à Unidade: criar localizadores por etapa, separando RPV de precatório, com regra de decurso de prazo para verificar o pagamento”, com o prazo legal de pagamento da RPV como fundamento. A lista de localizadores do modelo sugerido não aparece mais nessa recomendação.

O histórico completo está no arquivo `LEIA-ME.txt`, dentro da pasta `extensao`.
