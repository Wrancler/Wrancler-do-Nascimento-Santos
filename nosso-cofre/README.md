# Nosso Cofre — finanças do casal (Wrancler & Jenifer)

Sistema web de controle financeiro compartilhado. HTML + CSS + JavaScript puro (módulos ES), Firebase (Auth + Firestore) e Chart.js. Sem build: é só publicar a pasta.

## Testar agora (modo demonstração)

Enquanto `js/config.js` estiver com `apiKey` vazio, o sistema roda com **dados de exemplo salvos só no navegador**.

```bash
cd nosso-cofre
python -m http.server 8000     # ou: npx serve .
```
Abra http://localhost:8000 e entre como Wrancler ou Jenifer.
(Abrir o `index.html` direto com duplo clique não funciona, porque módulos JS precisam de um servidor.)

## Colocar em produção (Firebase novo, separado da barbearia)

1. Em https://console.firebase.google.com crie um **projeto novo** (ex.: `nosso-cofre`). Plano gratuito (Spark) basta.
2. **Authentication → Método de login → E-mail/senha**: ative.
3. **Authentication → Usuários → Adicionar usuário**: crie a conta do Wrancler e a da Jenifer.
4. **Firestore Database → Criar banco de dados** (modo produção, região `southamerica-east1`).
5. **Configurações do projeto → Seus apps → Web (`</>`)**: registre o app e copie o `firebaseConfig`.
6. Em `js/config.js`: cole o `firebaseConfig` e preencha os dois e-mails em `PEOPLE`.
7. Em `firestore.rules`: troque os dois e-mails de exemplo pelos mesmos e cole o arquivo em **Firestore → Regras → Publicar**.
8. **Authentication → Configurações → Domínios autorizados**: adicione o domínio do Vercel (ex.: `nosso-cofre.vercel.app`).
9. Publique a pasta no Vercel (Framework: *Other*, sem build command, output = raiz).

O banco começa vazio. Registrem a primeira contribuição e definam o planejado padrão em **Configurações**.

## Arquitetura

```
index.html            casca: login, menu lateral (desktop) e barra inferior (celular)
css/styles.css        identidade visual, responsivo, modo escuro, impressão
js/config.js          ← único arquivo a editar (Firebase + e-mails)
js/money.js           centavos, formatação R$ e datas dd/mm/aaaa, divisão sem perder centavos
js/constants.js       categorias, tipos de meta, modos de divisão
js/calc.js            regras de negócio (funções puras)
js/insights.js        inteligência: comparações, alertas, previsões e sugestões
js/store.js           camada de dados (mesma interface p/ Firebase e demo) + registro de alterações
js/firebase.js        adaptador Firebase (carregado só em produção)
js/demo.js            adaptador localStorage + dados de exemplo
js/forms.js           formulários: lançamento, meta, planejado
js/ui.js, charts.js   componentes e gráficos
js/views/*.js         as 10 telas
firestore.rules       segurança do banco
```

### Banco (Firestore) — `couples/{COUPLE_ID}/…`

| Coleção | Conteúdo |
|---|---|
| `entries` | lançamentos: `tipo` (entrada/saida), `valor` (centavos), `data`, `categoria`, `pessoa`, `descricao`, `observacao`, `metaId`, `divisao {modo, wrancler, jenifer, pctW}`, `criadoPor/Em`, `editadoPor/Em`, `excluido` |
| `goals` | metas: `nome`, `tipo` (inclui `reserva`), `valorObjetivo`, `valorInicial`, `contribuicaoMensal`, `prazo`, `status`, `descricao` |
| `plans/{AAAA-MM}` | planejado do mês por pessoa |
| `settings/main` | planejado padrão, divisão padrão, meta principal |
| `audit` | registro de alterações (só acrescenta, ninguém edita nem apaga) |

### Regras importantes já implementadas
- Valores sempre em **centavos inteiros**; divisões usam o método do maior resto (a soma sempre bate).
- Saldo, totais e percentuais são **derivados dos lançamentos** em tempo real: nada fica guardado em duplicidade, então não há como o saldo "desatualizar".
- Excluir manda para a **lixeira** (fora dos cálculos). Apagar de vez só a partir da lixeira, com confirmação — e as regras do Firestore também bloqueiam apagar algo que não esteja na lixeira.
- Aviso de **lançamento duplicado** (mesmo valor, data, categoria e pessoa).
- Qualquer um dos dois edita qualquer lançamento; toda criação/edição/exclusão fica no registro com autor, data e valores antes/depois.
- Sincroniza em tempo real entre os dois celulares e funciona com internet instável (cache local do Firestore).

### Como a "inteligência" calcula
- Comparações usam **meses fechados** (o mês corrente ainda está incompleto).
- Categoria acima da média: > 25% e pelo menos R$ 50 acima da média dos 3 meses anteriores.
- Previsão de meta: usa o ritmo dos aportes vinculados à meta; sem aportes, a contribuição mensal da meta; sem ela, a economia média do casal.
- Gasto recorrente: mesma descrição e categoria em 3 meses ou mais.

### Ideias para depois
PWA instalável, lembrete de contribuição no dia combinado, anexar comprovante (Firebase Storage), importar extrato CSV.
