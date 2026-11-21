# Win Dynamic Island

Ilha compacta para Windows, ancorada à borda escolhida: horizontal em cima/embaixo e vertical à esquerda/direita. Ao abrir, o painel cresce para dentro da tela. A mudança de orientação gira a disposição da ilha compacta; não divide nem redimensiona a área de trabalho.

Visual original: preto (#0A0A0A), branco suave (#F5F5F5) e lavanda (#B8A4FF), com superfícies escuras e trama neutra sutil em CSS. Não utiliza assets, personagens ou código do Kobi.

## Instalação e execução

Durante o desenvolvimento, execute somente o preview local (`pnpm dev`, com recarregamento mediante reinício, ou `pnpm build` + `pnpm preview`). O aplicativo será instalado quando chegar à v1; os passos de empacotamento são preparação para essa entrega.

Windows 10/11 x64, Node.js 24 LTS, pnpm 12.21.0.

Para abrir o preview nativo com um comando no PowerShell:

```powershell
.\start.ps1
```

O script prepara dependências ausentes, compila e abre o Electron em segundo plano, sem instalar MSIX. Requer Node.js 24 e permissão do PowerShell para executar scripts locais. Se já estiver aberto, não cria outra sessão. Para atualizar uma sessão iniciada pela versão atual:

```powershell
.\start.ps1 -Restart
```

O reinício solicita o encerramento normal e aguarda o salvamento das notas. Se isso falhar, não força a saída. Builds anteriores ao suporte a esse comando precisam ser encerrados uma vez pelo menu da bandeja. Logs ficam em `artifacts/preview-native*.log`.

A aplicação permanece nativa: containers Windows não hospedam sua interface gráfica no desktop do usuário. Não há serviço de backend separado que precise de Compose.

```powershell
npm install -g pnpm@12.21.0
pnpm install --frozen-lockfile
pnpm dev
```

Sem pnpm global: substitua `pnpm` por `npx --yes pnpm@12.21.0`.
Se o binário do Electron não for preparado pela instalação, execute `node node_modules/electron/install.js` uma vez. Esse é o instalador oficial incluído no pacote Electron.

```powershell
pnpm check
pnpm build
pnpm preview
```

`check` executa tipos, lint, testes e build. `preview` inicia o build local sem servidor Vite.

O helper de integração com Windows requer .NET 10 e pode ser compilado com `packaging/build-native.ps1`. O script `packaging/build.ps1` prepara o MSIX com as ferramentas MakeAppx e SignTool do Windows SDK; não instala o pacote. A leitura de notificações exige identidade de pacote e permissão nativa do usuário. No preview sem identidade, esse recurso fica indisponível. Spotify depende de uma sessão ativa nos controles de mídia do Windows.

## Interações

- Clique na ilha para abrir; use o botão − ou Escape para recolher.
- Em Ajustes, escolha Em cima, Direita, Embaixo ou Esquerda. A mesma escolha está no menu Orientação do tray.
- A ilha fica encostada na borda da área útil do monitor principal, respeitando a barra de tarefas. O painel aberto mantém a borda ancorada.
- Nas laterais, a marca se dispõe verticalmente; o relógio continua legível. O conteúdo expandido permanece na orientação normal de leitura.
- Ao perder foco, recolhe. Hover realça a superfície. O tamanho da janela é animado em 280 ms, com desaceleração e conteúdo em fade. A preferência de movimento reduzido desativa as animações nativas e CSS.
- O tray permite mostrar, ocultar e encerrar. Fechar a janela apenas oculta; Encerrar Island termina o processo.
- Orientação, animações, notificações e durações do Pomodoro ficam salvas neste computador.

Foco oferece timer e Pomodoro com pausa, retomada e intervalos. Tarefas permitem criar, editar, concluir e excluir. Notas têm salvamento automático e confirmação antes de excluir. Atalhos abrem Explorador, Calculadora, Bloco de Notas e navegador padrão. Também há abas de notificações, Spotify, textos copiados e bandeja de arquivos. IA e voz continuam fora do escopo.

## Arquitetura

- `src/main/index.ts`: janela, tray, foco e IPC validado.
- `src/preload/index.ts`: API explícita tipada, sem canal genérico.
- `src/shared/island.ts`: estado, enumeração das quatro bordas e geometria.
- `src/renderer/src/`: interface e estilos; textura sem imagens externas.
- `tests/`: ancoragem, dimensão, validação IPC, foco e encerramento.

Compacta: 400 × 32 unidades lógicas na horizontal, 32 × 400 na vertical. Expandida: até 650 × 460. A janela acompanha esse tamanho, sem superfície transparente permanente grande. Cantos arredondados permitem passagem de cliques por `setIgnoreMouseEvents`.

Sandbox e isolamento de contexto ativos, Node indisponível no renderer, validação do emissor/frame/URL e de todos os argumentos IPC. Navegação, novas janelas e permissões bloqueadas. Sem execução de shell, telemetria ou segredos.

O renderer mantém execução em segundo plano para evitar congelamento da renderização de uma janela transparente sem foco. O mascote tem movimento ocioso e passeios restritos ao cabeçalho e às abas. Clique nele para descansar/acordar. Desligar animações em Ajustes ou ativar movimento reduzido no Windows desativa passeios, gestos CSS, piscadas e acompanhamento do cursor. O relógio atualiza a cada 15 segundos; com timer ativo, a cada segundo. O reload automático está desativado para manter a CSP sem o preâmbulo inline de React Refresh; reinicie `pnpm dev` após editar.

## Validação

O workflow `.github/workflows/check.yml` executa tipos, lint, testes, build Electron e build C# no Windows quando o projeto for enviado ao GitHub. Testes simulados não substituem o aceite real de notificações, Spotify, arraste entre aplicativos, foco, DPI e suspensão/retomada.

Capturas e builds locais ficam em pastas ignoradas pelo Git. Electron pode criar seu cache técnico em userData.
