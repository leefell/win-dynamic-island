# Desktop Island — Janela de trabalho (0.2)

Base desktop para Windows, com Electron, React, TypeScript estrito, Vite e Tailwind. Interface original em português. Timer, tarefas, notas e atalhos são apenas conteúdo demonstrativo; não executam ações nem salvam dados.

## Executar

Pré-requisitos: Windows 10/11 x64, Node.js 24 LTS e pnpm 12.21.0.

```powershell
npm install -g pnpm@12.21.0
pnpm install --frozen-lockfile
pnpm dev
```

Sem instalar pnpm globalmente, substitua `pnpm` por `npx --yes pnpm@12.21.0` nos comandos. O download inicial do Electron pode demorar. A instalação permite somente o script de preparação do Electron.

```powershell
pnpm check
pnpm build
pnpm preview
```

`check` executa tipos, lint, testes e build. `build` gera `out/`; `preview` executa esse build sem servidor de desenvolvimento. O instalador é parte do Marco 5 e não foi implementado nesta entrega.

## Usar

- A aplicação abre como janela convencional, com barra de título, redimensionamento e presença na barra de tarefas.
- Use a navegação lateral para alternar entre visão geral, prévias de ferramentas e Área de trabalho.
- Em Área de trabalho, escolha Esquerda, Direita, Em cima, Embaixo ou Centralizar. Os quatro lados ocupam metade da área útil do monitor atual. A opção Centralizar restaura o tamanho padrão.
- Também é possível arrastar a janela pela barra de título e usar os encaixes do Windows. Os botões internos ajustam a geometria; não criam grupos de Snap do sistema nem reservam área de trabalho.
- Minimizar, maximizar e fechar usam os controles nativos. A janela permanece aberta ao perder foco; Escape não a recolhe.
- Fechar encerra a aplicação. Para mantê-la na bandeja, use explicitamente Ocultar na bandeja no menu do tray. Clique no ícone para reabrir.
- Uma segunda execução mostra a instância existente.

Atalho global e inicialização automática pertencem ao Marco 4. Não há configurações ou ações falsas para esses recursos no Marco 1.

## Organização e decisões

- `src/main/index.ts`: ciclo de vida, janela, tray e validação de IPC.
- `src/preload/index.ts`: ponte tipada com uma operação explícita de posicionamento.
- `src/shared/island.ts`: contratos e geometria em unidades lógicas do Electron.
- `src/renderer/src/`: interface React e estilos.
- `tests/`: testes da lógica crítica de posicionamento.
- `tests/main.test.ts`: fronteira IPC e ciclo de vida com Electron simulado.

A janela inicial mede até 1120 × 760 unidades lógicas, centralizada na área útil. É opaca, tem bordas nativas e não permanece sempre acima dos outros aplicativos. O desenho anterior de ilha flutuante foi substituído pela escolha explícita do usuário por uma janela completa semelhante à organização do OpenBot. A referência Kobi inspirou a proposta de assistente pessoal; nenhum asset ou código proprietário foi copiado.

Quando o monitor muda ou é removido, a geometria é limitada à área útil disponível. A posição escolhida não é salva entre execuções nesta versão. Em larguras menores, a navegação usa ícones acessíveis e o conteúdo ganha rolagem. Movimento reduzido do sistema é respeitado.

O renderer usa a redução padrão de atividade em segundo plano do Electron. Não há animação contínua; o relógio é atualizado a cada 15 segundos.

Segurança: sandbox e isolamento de contexto ativos, Node desativado no renderer, emissor/frame/URL e argumentos verificados no IPC, novas janelas e navegação bloqueadas, permissões negadas por padrão. Sem shell, telemetria, serviços remotos ou tokens. [Referência de segurança do Electron](https://www.electronjs.org/docs/latest/tutorial/security/).

Estado visual local usa React; Zustand, Zod, persistência e electron-builder serão adicionados quando houver necessidade nos marcos seguintes. Não há camadas vazias. TypeScript 6 foi selecionado por compatibilidade com typescript-eslint; as versões resolvidas ficam no lockfile.

O recarregamento automático do renderer está desativado para evitar o preâmbulo inline de React Refresh e manter a CSP restritiva. Reinicie `pnpm dev` após editar a interface. Não desative a CSP para desenvolver.

## Validação

Consulte `docs/window-design.md` para a validação da versão atual. `docs/validation.md` registra a versão anterior. `artifacts/` contém capturas locais e é ignorado pelo Git. Electron pode escrever cache e dados técnicos no diretório `userData` padrão mesmo sem persistência de funcionalidades.
