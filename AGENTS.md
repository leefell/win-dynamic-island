# Escopo
- Mascote: limitar passeios e animações à faixa do cabeçalho e das abas, acima da linha divisória; nunca entrar no conteúdo das telas.
- Desenvolvimento: usar preview e reiniciar quando necessário; instalar apenas ao chegar à v1.
- Interface: Dynamic Island ancorada à borda; horizontal em cima/embaixo e vertical à esquerda/direita, expandindo para dentro da tela. Não usar janela desktop convencional.
- Visual: preto #0A0A0A principal, branco suave #F5F5F5 secundário e lavanda #B8A4FF de destaque; superfícies escuras e textura sutil neutra.
- Manter TypeScript estrito, renderer sem Node e IPC explícito com validação de emissor e argumentos.
- Executar lint, testes, tipos e build após alterações relevantes; documentar limites da validação no Windows.
- Implementação autorizada de Foco (timer e Pomodoro), Tarefas, Notas e Atalhos, com persistência local. Notificações do Windows, Spotify, Área de transferência e bandeja temporária de arquivos também estão autorizados. IA e voz continuam fora do escopo.
