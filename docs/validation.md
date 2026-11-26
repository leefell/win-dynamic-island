# Validação do Marco 1

Data: 15/11/2026. Ambiente: Windows build 26300, tela principal 1920 × 1080, escala 125%, Node 24.18.0, pnpm 12.21.0, Electron 45.3.2.

## Verificações executadas

- Instalação pelo lockfile e verificação de dependências: sem conflitos.
- `pnpm check`: TypeScript, ESLint, 11 testes Vitest e build aprovados.
- Três testes de geometria: centralização, origem negativa/barra superior e área útil pequena.
- Oito testes com Electron simulado: opções de segurança, rejeição de outro emissor/subframe/URL/argumentos, expansão, passagem de cliques, recolhimento por blur e distinção entre ocultar e encerrar. Esses testes não substituem os testes nativos da bandeja/foco.
- Desenvolvimento: Electron iniciou e React renderizou; expansão por clique confirmada pela árvore de acessibilidade.
- Produção sem servidor Vite: abertura, expansão, navegação entre as duas prévias e recolhimento por botão verificados no Windows.
- Dimensões físicas observadas: 258 × 65 compacta; 510 × 488 expandida, correspondentes à escala de 125%. Centralização observada em ambos os estados.
- Capturas locais `artifacts/expanded.png` e `artifacts/compact.png` inspecionadas: conteúdo, botão de recolher e rodapé visíveis.

## Correções durante a validação

- TypeScript 7 não era suportado pelo typescript-eslint instalado; fixada a série 6.0.
- A classe `collapse` conflitou com utilitário Tailwind; renomeada para `collapse-button`.
- Altura expandida ajustada para o rodapé não ser cortado.
- Uma captura após ociosidade ficou vazia, com geometria atualizada e árvore antiga. Desativada a redução de execução do renderer em segundo plano (`backgroundThrottling: false`) para manter as transições da janela flutuante. Após reiniciar, um ciclo completo de abrir/recolher e a captura compacta passaram. Ainda é necessário validar ociosidade prolongada e sessão bloqueada em uso normal.

## Pendências de validação nativa

- Escape e perda de foco/clique fora: a automação não conseguiu obter foco do Windows; não declarou sucesso nesses passos.
- Tray: a captura do desktop da sessão de automação exibiu somente o papel de parede, sem bandeja. Mostrar, ocultar e encerrar por menu estão implementados e seus callbacks cobertos em teste, mas ainda precisam de operação real no tray.
- Passagem de cliques nas margens/cantos para uma janela atrás: API e validação cobertas por teste; falta prova ponta a ponta com dois aplicativos.
- Troca real de monitor, mudança de DPI/resolução, Windows 10, suspensão/retomada, teclado com leitor de tela e sessões longas.
- Consumo: uma amostra preliminar de cinco segundos, antes do ajuste de backgroundThrottling, observou 371,2 MiB na soma dos working sets de quatro processos e 0 segundos de CPU na precisão da amostra. Working sets podem contar páginas compartilhadas mais de uma vez. Isso não é limite de consumo nem medição representativa da versão final.

## Roteiro de aceite manual

1. Execute `pnpm dev`; confirme que a ilha aparece sem retirar o foco do aplicativo atual.
2. Passe o mouse, clique, alterne as abas, recolha e repita após alguns minutos sem interação.
3. Abra a ilha e pressione Escape. Abra novamente e clique em outro aplicativo.
4. Coloque uma janela atrás da ilha e verifique cliques nos cantos e na margem transparente.
5. No tray, teste ocultar, mostrar e encerrar; confirme que todos os processos desta aplicação terminaram.
6. Execute `pnpm build` e `pnpm preview`; repita os passos.
7. Repita em outros DPIs, monitores e Windows 10 antes de considerar a base homologada.

O código do Marco 1 está entregue; a homologação nativa completa permanece pendente nos cenários acima. Nenhum marco seguinte foi iniciado.


## Validação das correções da auditoria

- `pnpm check` passou no Windows com TypeScript, ESLint, 107 testes em 18 arquivos e build Electron.
- O helper C# foi publicado para Windows x64 com o runtime .NET incluído. O preview foi reiniciado pelo fluxo normal de encerramento. O arquivo de log de erros ficou vazio após a abertura.
- A preparação usada pelos dois pacotes instalou 33 dependências de produção na pasta de teste. A árvore veio sem links simbólicos e carregou `zod`, `ical.js` e `google-auth-library` a partir da pasta preparada.
- Falta verificar a interação real com a captura nas quatro bordas e a entrega de lembretes pelo Windows. A autorização da central de notificações em paralelo com o Spotify depende de uma sessão com identidade de pacote. Nesta rodada, foram verificados o código compilado e a preparação de dependências, sem assinatura, instalação ou teste do pacote final.

## Validação da animação da ilha

- Tipos, lint, 108 testes e build Electron passaram no Windows.
- No preview isolado, as quatro bordas mantiveram a ancoragem durante abertura, recolhimento e reabertura no meio da transição. A margem recortada ficou fora da área de interação do renderer. A altura mínima imposta pelo Windows exigiu correção de posição na borda inferior.
- A passagem de cliques entre aplicativos e a taxa de quadros em outros PCs ainda precisam de validação manual.
