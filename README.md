# Win Dynamic Island

A Island é um painel de produtividade para Windows que fica na borda da tela. Clique para abrir suas tarefas, notas e atalhos. Quando terminar, recolha o painel e volte ao que estava fazendo.

![Island aberta em Meu dia, com o mascote robô no cabeçalho](docs/images/preview.png)

## O que dá para fazer

- **Organizar o dia** — Crie tarefas com prazos e lembretes e veja o que está pendente em Meu dia.
- **Manter o foco** — Use um timer simples ou alterne períodos de foco e descanso com o Pomodoro.
- **Anotar e encontrar** — Escreva notas com salvamento automático, capture uma ideia pelo teclado e busque em tarefas, notas e atalhos.
- **Abrir o que você usa** — Guarde atalhos para aplicativos, sites e ações da própria Island.
- **Manter itens à mão** — Ative o histórico de textos copiados, deixe arquivos na bandeja temporária para arrastar depois e controle a reprodução do Spotify.

Tarefas, notas e preferências ficam salvas neste computador.

## Como experimentar

A versão atual é uma prévia para **Windows 10 ou 11 de 64 bits**. Extraia o ZIP inteiro em uma pasta local, como **%LOCALAPPDATA%\Island**, e abra **Island.exe**. Em computadores com Área de Trabalho redirecionada para a rede, use a pasta local para executar a Island.

## Como usar

- **Clique na ilha** para abrir. Use o botão **−** ou **Esc** para recolher.
- Em **Ajustes**, escolha a borda da tela em que a ilha vai ficar.
- Clique no robô do cabeçalho para colocá-lo em descanso ou acordá-lo.
- Pressione **Ctrl + Shift + K** para buscar de qualquer aplicativo enquanto a Island estiver aberta. Dentro do painel, use **Ctrl + K**.
- Pressione **Ctrl + Shift + Espaço** para abrir a captura rápida e registrar uma tarefa ou nota.
- Use o ícone da Island perto do relógio do Windows para mostrar, ocultar ou encerrar o aplicativo.

Os lembretes de tarefas funcionam com a Island em execução e as notificações ativadas em Ajustes. A leitura da central de notificações do Windows está indisponível no ZIP portátil. O controle do Spotify aparece quando há uma sessão ativa.

<details>
<summary>Para quem desenvolve</summary>

Com Node.js 24, rode `./start.ps1` no PowerShell para abrir a prévia do código. Use `./start.ps1 -Restart` para atualizar a sessão e `pnpm check` para executar as verificações.

[Gerar o ZIP portátil](packaging/build-portable.ps1) · [Validação no Windows](docs/validation.md)

</details>
