import type { GuideContent } from ".";

const pt: GuideContent = {
  start: {
    title: "Primeiros passos",
    summary: "O que é o Gelbien, onde ficam seus dados e o que configurar primeiro.",
    intro: [
      "O Gelbien ajuda você a ver para onde vai o seu dinheiro e a decidir para onde ele deve ir. Você registra o que gasta, define um orçamento para cada mês, lista as contas que se repetem e junta dinheiro para suas metas. Em troca, tem uma visão clara de cada mês: quanto sobra, o que está por vir e o que mudar.",
      "Seus dados ficam numa planilha do Google no seu próprio Google Drive, chamada **Gelbien — seu nome**, criada na primeira vez que você entra. O Gelbien só consegue abrir os arquivos que ele mesmo cria, não o resto do seu Drive, e nunca pede senha de banco. Tudo o que você salva vai para essa planilha: ela é sua para abrir, copiar ou apagar.",
      "Só quer conhecer? **Explorar a demonstração**, na tela de entrada, carrega dados de exemplo que ficam só no seu navegador. Dá para entrar com o Google depois, pelo Perfil.",
    ],
    steps: [
      { title: "Entre com o Google", body: "Na tela de entrada, escolha **Continuar com o Google** e deixe marcada a permissão do Google Drive: o Gelbien precisa dela para criar a planilha. Isso acontece uma vez só; depois você vai direto para o painel." },
      { title: "Escolha idioma e moeda", body: "Vá em **Perfil → Preferências**. Escolha English, Português ou Français e a moeda em que todos os valores aparecem. Os dois ficam salvos na sua planilha, então todos os seus aparelhos seguem a mesma configuração." },
      { title: "Informe sua renda e um orçamento", body: "Na página **Orçamento**, digite sua renda líquida mensal e um limite de gasto para as categorias que importam. Não sabe que limites usar? **Sugerir pelos últimos 3 meses** funciona depois de algumas semanas de gastos registrados. Veja Orçamento, mais abaixo." },
      { title: "Liste suas contas recorrentes", body: "Aluguel, celular, seguro, streaming: adicione em **Gastos recorrentes**, na página Orçamento. O Gelbien passa a lembrar você quando vencem e já separa esse dinheiro no orçamento antes que ele saia." },
      { title: "Registre os gastos na hora", body: "Toque no botão dourado **+** sempre que gastar. Leva poucos segundos, e quanto mais constante você for, mais úteis ficam os gráficos, os números e as sugestões." },
      { title: "Opcional: suas contas e uma meta", body: "Na página **Metas**, adicione suas contas bancárias e cartões e depois uma meta, como uma viagem ou um carro. Uma vez por mês você atualiza os saldos, e o Gelbien mostra seu patrimônio e quando você vai alcançar cada meta." },
    ],
    tips: [
      "O **seletor de mês**, no topo de todas as páginas, define o mês que você está vendo. O painel, o orçamento e a lista de gastos seguem esse mês. Toque no nome do mês para ir a qualquer mês, ou em **Este mês** para voltar. Na página Gastos, ele também oferece **Todo o período**.",
      "Para voltar a este guia: no celular, toque na sua foto no canto superior direito e depois em **Guia**; no computador, use o botão **?** no topo de cada página ou **Guia** no menu lateral. Ele abre na seção da página em que você estava.",
      "O Gelbien funciona no celular e no computador. No celular, use **Adicionar à tela de início** do navegador para abri-lo como um aplicativo.",
      "Se algo não for salvo (sem conexão, armazenamento do Google cheio…), o Gelbien explica o motivo e guarda o que você digitou para tentar de novo. Nada se perde.",
    ],
  },

  add: {
    title: "Registrar um gasto",
    summary: "O botão +, recibos com IA, dividir uma compra, reembolsos, entradas e edições.",
    intro: [
      "Registrar gastos é o que você mais vai fazer, então foi feito para levar segundos. Abra o formulário **Novo gasto** pelo botão dourado **+** (no centro da barra inferior no celular, no canto inferior direito da maioria das páginas no computador), pelo botão **Novo gasto** do menu lateral, ou apertando **N** no teclado em qualquer lugar do app.",
      "Só o valor e a categoria são obrigatórios. O resto deixa seus gráficos e sugestões mais precisos, e boa parte se preenche sozinha.",
    ],
    steps: [
      { title: "Valor e data", body: "O formulário é um tíquete: o número grande é o valor, então digite ali. **Quando** começa em hoje; toque para escolher outro dia no calendário (toque no nome do mês para voltar mais). Datas futuras não são aceitas: registre as coisas quando acontecem." },
      { title: "Onde e o quê", body: "**Onde** é a loja ou o lugar em que você pagou (mercado, Uber, o proprietário do imóvel); **O quê** é o que foi (compras da semana, corrida para casa). Se você já comprou ali antes, ao sair do campo o Gelbien preenche a categoria, a subcategoria, a forma de pagamento e a prioridade que você usou da última vez, e se é um custo fixo. Se você escolheu a categoria antes, ela fica, e o resto vem da última vez ali naquela categoria. O que você mesmo escolheu nunca muda. Aparece \"Preenchido pelo seu histórico em…\"." },
      { title: "Categoria e subcategoria", body: "No celular, deslize a faixa no topo: a categoria que parar no meio é a escolhida, e o tíquete fica da cor dela. Também dá para tocar numa delas, ou tocar no nome da categoria para ver todas de uma vez. No computador, elas aparecem com o nome: clique numa e a seta vai até ela. Se houver mais categorias do que cabem, aparecem as primeiras e **Mais** abre todas; coloque as que você mais usa no começo, na página Categorias. Se a categoria tiver subcategorias (Mercado → Supermercado, Padaria…), as que você mais usa aparecem embaixo do nome, e **+5** (ou quantas faltarem) mostra o resto; escolher uma é opcional. A categoria também define a prioridade que você costuma usar nela. As categorias são editadas na página Categorias." },
      { title: "Pago com e prioridade", body: "**Pago com** é o cartão ou a conta que você usou; o último já vem selecionado. **Prioridade**: Essencial (você precisa), Importante (vale a pena, mas tem margem) ou Supérfluo (seria bom ter). Seja sincero nas prioridades: elas alimentam o gráfico Essencial vs. supérfluo e as dicas da revisão do mês." },
      { title: "Salvar", body: "**Salvar** fecha o formulário. No computador, **Salvar e adicionar outro**, logo abaixo, deixa o formulário aberto para o próximo. Todo salvamento mostra um **Desfazer** por alguns segundos, caso você tenha tocado rápido demais." },
      { title: "Ler um recibo (opcional)", body: "No celular, toque em **Recibo** e tire uma foto ou escolha um arquivo. No computador, use **Adicionar recibo**, no canto superior direito do tíquete, solte uma foto ou PDF em qualquer lugar do formulário, ou cole (Ctrl/⌘+V). Colar ou soltar um recibo em qualquer página começa um gasto novo com ele. Com uma IA conectada no Perfil, o Gelbien lê o valor, a data, o estabelecimento, a categoria e mais. Os campos que ele preencheu ganham a etiqueta **IA**, e os que ficaram incertos ganham um ⚠ para você conferir. Deixe **Salvar no meu Drive** ligado para guardar o recibo numa pasta \"Gelbien Receipts\" no seu Drive, ou desligue para usar o recibo só para preencher o formulário." },
      { title: "Dividir uma compra entre categorias", body: "Um recibo com coisas de tipos diferentes, como mercado e uma blusa na mesma loja? Toque em **Dividir**, nos extras. Cada parte é uma linha com o seu valor. Toque numa linha e escolha a categoria dela lá em cima, como em qualquer gasto. Se você já digitou o total, só precisa digitar as outras partes: a primeira **fica com o resto**, então a soma sempre bate. Se você digitar nela, o total passa a ser a soma das partes. Diga o que foi cada parte, se quiser, e use **Adicionar item** para listar várias coisas e somar. Cada parte conta no orçamento da sua categoria. **Uma categoria só** junta tudo de novo." },
      { title: "Gasto ou entrada", body: "A moeda no topo do formulário diz o que você está registrando: toque no outro lado para virá-la. **Gasto** é o de sempre. **Entrada** é dinheiro que entrou fora da sua renda: um presente, um bico, algo que você vendeu, cashback, juros. Não é gasto, então o tíquete fica verde e pede menos: o tipo de entrada, o valor, de quem veio, o quê e quando." },
      { title: "O que uma entrada faz", body: "Uma entrada é um extra do mês da data dela; você não escolhe para onde vai, porque não estava planejada. Primeiro ela cobre as categorias que passaram do limite, começando pela que mais passou (elas aparecem como **Coberto** na página Orçamento e no painel; passe o mouse, ou toque no celular, para ver por quê), e o que sobra conta como guardado naquele mês: soma na renda, na economia e na taxa de economia do mês. Seus limites não mudam. Antes de salvar, **Para onde vai** diz quanto cobre o que passou do limite e quanto fica guardado, com cada categoria coberta logo abaixo. Ela aparece na lista de Gastos em verde-menta, com um +, e tocar nela abre para editar ou excluir." },
      { title: "Extras: nota, recorrente, custo fixo e reembolso", body: "Os extras ficam no fim do tíquete no celular e do lado direito dele no computador. Toque num deles para ligar: ele fica dourado, e o que precisar abre no próprio tíquete. Toque de novo para desligar. **Nota**: o que quiser lembrar. **Recorrente**: liga este pagamento a uma das suas contas recorrentes, ou adiciona como uma nova na página Orçamento (veja Contas recorrentes). **Custo fixo**: igual todo mês, como aluguel ou plano de celular, então não conta como gasto do dia a dia; o Gelbien liga sozinho nas categorias em que você costuma usar. **Reembolso**: dinheiro que voltou de uma compra; sai do que você gastou naquela categoria e aparece em verde." },
      { title: "Parcele a compra", body: "Comprou parcelado no cartão? Ligue **Parcelas**, nos extras: escolha em quantas vezes, se há juros (aí digite o total com juros) e se a primeira parcela cai neste mês ou no próximo (no próximo quando a compra foi depois do fechamento da fatura). O Gelbien salva um gasto por mês (*Notebook · 3/12*), cada um no orçamento do seu mês, então o mês que vem já conta a parcela dele. A última parcela fica com os centavos que sobram, para o total bater certinho. O que falta pagar conta como dívida no seu patrimônio." },
      { title: "Editar ou excluir", body: "Toque em qualquer gasto (na lista de Gastos ou em listas como Maiores gastos) para abri-lo de novo. Mude o que precisar e salve, ou exclua com a lixeira (**Excluir**, embaixo de Salvar, no computador). A exclusão pede confirmação e oferece Desfazer." },
    ],
    tips: [
      "Sem IA conectada? Tudo funciona igual; você só digita os campos.",
      "As chamadas à IA vão direto do seu navegador para o provedor que você escolheu. Sua chave fica guardada só no seu navegador.",
      "Registre na hora, mesmo que aproximado. Um gasto aproximado hoje vale mais do que um perfeito que você esquece.",
    ],
  },

  dashboard: {
    title: "Painel",
    summary: "Seu mês num relance: quanto sobra, o que vence e para onde foi o dinheiro.",
    intro: [
      "O painel responde a uma pergunta: como estou indo este mês? Tudo nele segue o seletor de mês no topo e se atualiza assim que você registra um gasto. Veja de cima para baixo.",
    ],
    steps: [
      { title: "Avisos: o que fazer agora", body: "Só aparecem quando necessário. **Hora do check-in mensal** pede para atualizar os saldos das contas (veja Metas). **\"Mês\" acabou — veja como foi** abre a revisão do mês que terminou. **Estas contas foram pagas?** lista contas recorrentes cobradas recentemente sem gasto registrado: toque em **Pago** (ou **Todas pagas**) para registrar, ou em ✕ para pular desta vez." },
      { title: "O número principal: gasto no mês", body: "Quanto você gastou, que parte do orçamento isso é e a variação em relação ao mês passado. A etiqueta ao lado diz se você está **no ritmo** (e para onde o mês está indo), indo além ou já acima do orçamento. A barra é o orçamento inteiro: dourado para o que já foi gasto, listrado para as contas a pagar, vazio para o que está livre, e uma moeda dourada onde o plano diz que os gastos deveriam estar hoje (contas nos dias de vencimento, o resto distribuído por igual), para que um aluguel grande no começo do mês não pareça gasto demais. Embaixo: **Livre para gastar** depois dessas contas, **Por dia** (gaste menos que isso por dia e você fecha o mês dentro do orçamento) e **Contas a pagar**. Num mês passado, a etiqueta mostra como o mês terminou. No celular o card é mais curto: quanto você gastou, depois o mesmo orçamento em forma de rosca, com o que falta pagar, o que está livre e o orçamento ao lado, e a sua mesada diária embaixo. A rosca fica âmbar quando você vai passar do orçamento e vermelha quando já passou." },
      { title: "Os quadros", body: "**Economizado** (ou **Déficit**): renda líquida menos gastos, com sua taxa de poupança. **Média por dia** dos gastos. **Supérfluo**: o que foi para coisas marcadas como supérfluas. **Autonomia**: por quantos meses sua reserva cobriria seu orçamento, mais 10% para o que o plano não prevê, se a renda parasse (sem orçamento, seus gastos de sempre; precisa das suas contas em Metas); abaixo de 3 meses fica vermelho, de 3 a 6 âmbar, 6 ou mais verde. Depois, **Gastos fixos**, número de **Lançamentos**, **Recorrentes / mês** (contas e assinaturas por mês) e quanto você gastou no ano." },
      { title: "Os gráficos", body: "**Ritmo de gastos**: seu gasto acumulado comparado ao ritmo planejado e ao mês passado. O ritmo planejado coloca cada conta recorrente (e qualquer custo fixo que você registrou) no dia do vencimento e distribui o resto do orçamento por igual; assim, o aluguel no dia 1 aparece como um degrau no começo, em vez de fazer parecer que você está acima do ritmo o mês todo. No mês atual, uma **Previsão** tracejada continua até o último dia: o que você já gastou, mais as contas ainda a vencer nas datas delas, mais o seu gasto de costume no dia a dia (a média dos últimos três meses, sem as contas) para cada dia que falta. A faixa sombreada em volta mostra quanto um mês normal varia, e o quadro acima diz para onde você está indo e quanto isso fica acima ou abaixo do plano (também aparece na etiqueta ao lado do número grande no topo). **Para onde foi**: a fatia de cada categoria. **Orçamento por categoria**: cada categoria contra o seu limite, com **Compromissos** (parcelas e financiamentos: previsto × pago) primeiro. **Próximas cobranças**: os próximos 30 dias (toque em ✓ para registrar uma que você já pagou). **Metas**: o progresso de cada meta e quando ela chega (com as mesmas etiquetas No caminho, Atrasada e Aguardando da página de Metas) e seu patrimônio, com os últimos seis meses. **Compromissos**, só enquanto houver parcelas ou financiamentos a pagar: quanto comprometem neste mês, quanto ainda falta e quando cada um acaba, como o quadro da página de Orçamento. **Últimos 12 meses**: renda, gastos e poupança mês a mês; o dinheiro extra (presentes, bicos) fica em cima da renda, em verde-menta. **Gastos por dia**: um calendário em que mais claro quer dizer dia mais pesado. **Fluxo do dinheiro**: da renda para as categorias e a poupança, com o dinheiro extra numa faixa própria, em verde-menta. **Onde você mais compra**: para onde foi o dinheiro do dia a dia neste mês, por valor ou por número de visitas, com os lugares novos marcados (contas e custos fixos ficam de fora, senão o aluguel ficaria sempre no topo); toque num deles para ver os gastos. Depois, **Maiores gastos**, **Formas de pagamento**, **Projeção da reserva**, **Gastos por prioridade** (essencial, importante e supérfluo em cada um dos últimos seis meses, em valores ou como fatia do que você gastou, com uma linha dizendo se o supérfluo está subindo ou caindo) e, no computador ou tablet, **O ano num relance**." },
    ],
    tips: [
      "Todo gráfico tem um botão de tabela no canto que troca o desenho pelos números exatos.",
      "Os gráficos mostram as maiores categorias e agrupam o resto em \"Demais\" para continuarem legíveis.",
      "Veja meses passados com o seletor de mês: o painel vira um resumo daquele mês.",
    ],
  },

  expenses: {
    title: "Gastos",
    summary: "Tudo o que você registrou: buscar, filtrar, editar, excluir ou exportar.",
    intro: [
      "A página Gastos lista tudo o que você registrou, do mais recente ao mais antigo (no mesmo dia, o último que você adicionou primeiro), com a data de cada dia ao lado. No topo fica quanto a lista soma e quantos gastos ela mostra. Ela segue o mês escolhido no topo da página; toque no mês e escolha **Todo o período** para ver todo o histórico.",
    ],
    steps: [
      { title: "Ver o mês dia a dia", body: "A faixa é o mês, um bloco por dia: quanto mais claro, mais você gastou. Aponte para um dia, ou deslize o dedo pela faixa, para ver o total dele. Clique, ou solte o dedo, e a lista vai até aquele dia. A faixa segue seus filtros: ao escolher uma categoria, ela mostra os dias em que você gastou nela, na cor dela." },
      { title: "Encontrar um gasto", body: "Digite na busca para procurar em descrições, estabelecimentos, observações e categorias. No computador, os filtros ficam sempre abertos ao lado da lista: as categorias com quanto você gastou em cada uma, depois prioridade, forma de pagamento e ordem. No celular, **Filtros** abre todos de uma vez, e o botão acompanha você enquanto desce a lista. Escolha quantos quiser: duas categorias mostram os gastos das duas, e somar uma forma de pagamento deixa só os que foram pagos assim. Toque de novo num filtro para tirar." },
      { title: "Limpar os filtros", body: "Sempre que houver algo filtrado, **Limpar** aparece ao lado do número de gastos e mostra tudo de novo com um toque. No celular, também fica no topo do painel Filtros, e é o ✕ no botão Filtros que acompanha você pela lista." },
      { title: "Ler uma linha", body: "Cada linha tem o ícone da categoria, a descrição, a subcategoria (ou a categoria), o estabelecimento e o valor. Ícones pequenos marcam gastos recorrentes (↻), compras divididas entre categorias e recibos anexados (📎). Reembolsos aparecem em verde, e entradas, como um presente, com um +." },
      { title: "Editar ou excluir", body: "Toque numa linha para abrir o gasto no formulário, com a prioridade, a forma de pagamento e as observações. Mude o que quiser e salve, ou exclua. Uma compra dividida abre com todas as suas partes." },
      { title: "Exportar", body: "O botão de baixar ao lado do total salva os gastos que estão aparecendo, já com seus filtros. **Extrato (imagem)** cria uma imagem que se lê como uma fatura: cada gasto, o total por categoria e a soma de tudo. Você vê antes, depois baixa ou envia. Cabem até 400 gastos, e uma lista longa vira várias imagens. **Planilha (CSV)** salva um arquivo que abre em qualquer programa de planilhas." },
    ],
    tips: [
      "Na página Orçamento, tocar numa categoria abre esta lista já filtrada por ela no mês; no painel, tocar num estabelecimento abre a lista com essa busca.",
      "Busca + **Todo o período** é o jeito mais rápido de responder \"quando foi a última vez que paguei…?\"",
    ],
  },

  budget: {
    title: "Orçamento",
    summary: "Sua renda, um limite por categoria e como o mês está indo em relação ao plano.",
    intro: [
      "Um orçamento é um plano para a sua renda: quanto você se permite gastar em cada categoria e quanto sobra para guardar. O Gelbien compara esse plano com o que você realmente gasta, o mês inteiro, para você corrigir o rumo antes do mês acabar em vez de descobrir depois.",
      "O primeiro orçamento não precisa ser perfeito. Comece pelo que você realmente gasta e vá baixando uma ou duas categorias a cada mês.",
    ],
    steps: [
      { title: "Informe sua renda", body: "No primeiro quadro, digite sua **Renda líquida** mensal (depois dos impostos) no campo grande em verde e a **Bruta** (antes dos impostos) embaixo. O Gelbien usa a líquida, o que realmente cai na sua conta, para todo o resto. A barra entre as duas mostra quanto da bruta fica com você (verde) e quanto vai para impostos e descontos (vermelho), com a sua alíquota efetiva." },
      { title: "Defina um limite por categoria", body: "Em **Limites de gasto**, digite um valor mensal ao lado de cada categoria. Deixe em branco a categoria que não precisa de limite. A barra colorida mostra a fatia de cada categoria na sua renda líquida: aponte para uma cor, ou toque nela no celular, para ver qual é (o que for planejado além da renda fica listrado de vermelho), e os totais mostram o **Gasto planejado**, a **Poupança planejada** (renda menos gasto planejado, ou **Distribuído a mais** se o plano passar da renda) e sua taxa de poupança. Parcelas e financiamentos não precisam de limite: são a linha **Compromissos** no topo, preenchida sozinha com o que comprometem no mês, e esses pagamentos não contam no limite da categoria. Assim o gasto planejado, e a economia com que suas metas são comparadas, sempre os inclui." },
      { title: "Comece com uma ajuda", body: "**Sugerir pelos últimos 3 meses** preenche cada limite com a sua média de gasto naquela categoria (sem parcelas e financiamentos), arredondada para cima de 10 em 10. **Copiar mês anterior** copia o plano do mês passado. Os dois só preenchem o formulário; nada é salvo até você tocar em Salvar." },
      { title: "Escolha os meses em que vale", body: "Em **Aplicar a**: **Todos os meses** salva como seu orçamento padrão, usado por todo mês que não tem um plano próprio. **Só \"mês\"** salva um plano personalizado só para este mês, um mês de férias, por exemplo. Um mês com plano personalizado mostra **Orçamento personalizado para este mês**, com **Usar padrão** para voltar." },
      { title: "Salvar", body: "Suas mudanças esperam numa barra na parte de baixo da tela: **Salvar**, ou **Redefinir** para descartar. Se tentar sair da página ou mudar de mês antes, o Gelbien pergunta se quer salvar." },
      { title: "Acompanhe o mês em Planejado × real", body: "O número grande é quanto está **Livre para gastar** no mês, já separando as contas ainda a pagar; do outro lado fica o total **Planejado**. Na barra, a parte cheia é o que você gastou, a listrada são essas contas, e a marquinha **hoje** é onde você estaria no ritmo planejado (contas no vencimento, o resto do orçamento distribuído por igual). Embaixo, uma linha para cada coisa: **Gasto**; **Contas ainda a pagar**; **Ritmo**, quanto você está abaixo ou acima dessa marca; e **Dinheiro extra**, quando entrou algum (um presente, um bico), com quanto cobriu categorias que passaram do limite e quanto ficou guardado. Essas categorias aparecem como **Coberto**, com a parte paga listrada em verde-menta. Quando o mês acaba, o número grande é quanto **Sobrou** do plano, ou quanto você passou dele, e a linha **Guardado** compara a poupança real com a planejada." },
      { title: "Confira cada categoria", body: "Cada limite tem uma barra de progresso e um status: **Dentro**, **Atenção** (passou do seu nível de aviso, 85% do limite por padrão, ajustável no Perfil), **Na medida** em dourado (o limite usado até o último real: 100%, sem passar) ou **Acima**. Toque numa categoria para ver os gastos dela no mês, ou toque no ícone dela para uma olhada rápida: uma barra do que cada subcategoria levou contra o limite, quanto sobra ou passou, e quantos gastos foram (parcelas e empréstimos aparecem à parte, porque contam em Compromissos). A lista começa por onde você mais gastou; troque para **Ordem das categorias** no topo do quadro para manter a ordem das suas categorias (o Gelbien lembra a sua escolha)." },
      { title: "Revise o mês quando ele acabar", body: "Quando um mês termina, abra a revisão pelo aviso no painel ou por **Ver a revisão do mês** na página Orçamento. Ela mostra quanto você gastou e guardou, seu patrimônio e **O que mudar**: um limite que você sempre estoura (aumente, ou planeje cortar), um que nunca usa (diminua e libere dinheiro para as metas), gastos sem limite, assinaturas que você não tem certeza se valem. Depois, planejado × real por categoria, o que mudou em relação ao normal e seus maiores gastos. **Planejar \"próximo mês\"** leva direto ao próximo orçamento." },
    ],
    tips: [
      "Categorias sem limite continuam contando nos gastos; Planejado × real mostra quanto foi para elas.",
      "Uma regra prática com a qual muita gente começa: mais ou menos metade da renda líquida para necessidades, menos de um terço para desejos e pelo menos um quinto para poupança e dívidas.",
    ],
  },

  recurring: {
    title: "Contas recorrentes, assinaturas e financiamentos",
    summary: "Aluguel, contas de casa e assinaturas, e também parcelas, empréstimos e financiamentos: lembretes, o ✓ para registrar e como quitar dívidas antes.",
    intro: [
      "Gastos recorrentes são os pagamentos que se repetem: aluguel, celular, seguro e contas de casa (**contas**), Netflix, Spotify ou academia (**assinaturas**). Com eles listados, o Gelbien lembra você quando cada um vence, separa o dinheiro no orçamento antes de ele sair da conta e mostra quanto custam de verdade por mês e por ano.",
    ],
    steps: [
      { title: "Adicionar um", body: "Na página Orçamento, em **Gastos recorrentes**, toque em **Adicionar recorrente**. Escolha **Conta** ou **Assinatura** e preencha o **Nome**, o **Local / Estabelecimento** (quem cobra; vai junto em cada pagamento), o **Valor** e o **Ciclo de cobrança** (de semanal a anual), a **Categoria** e a **Subcategoria** opcional, o **Dia da cobrança** (para os mensais) ou a data da **Próxima cobrança** (para os outros ciclos), a forma de **Pagamento** e o **Status**: Ativo, Pausado, Cancelado ou, para assinaturas, Teste grátis com a data em que termina. Assinaturas também ganham uma nota em **Vale a pena?**." },
      { title: "Ou adicione ao registrar um gasto", body: "No formulário de gasto, ligue **Recorrente**, nos extras. Escolha qual gasto recorrente é este pagamento, ou **Adicionar um novo**: ele entra na página Orçamento com o valor, a categoria e o estabelecimento deste gasto, repetindo a partir da data dele." },
      { title: "Registre cada pagamento", body: "Quando chega o dia de uma conta, ela aparece em **Estas contas foram pagas?** no painel: toque em **Pago** para registrar. Pagou antes? Toque no ✓ ao lado dela em **Próximas cobranças**, no painel, ou na lista de **Gastos recorrentes**, na página Orçamento; ela é registrada com a data de hoje. Cobranças registradas mostram um ✓ verde com a data. Passe o mouse por cima (ou toque, no celular) para remover aquele gasto; o Gelbien pede confirmação antes." },
      { title: "Veja quanto custam", body: "O quadro de Gastos recorrentes mostra o total ativo por mês e por ano, e quanto disso são assinaturas, geralmente o lugar mais fácil para cortar. Testes grátis aparecem marcados com a data de fim para você cancelar a tempo." },
      { title: "Empréstimos e financiamentos", body: "Financiamento imobiliário, de carro, empréstimo pessoal, estudantil, leasing: na página de Orçamento, em **Compromissos**, toque em **Novo compromisso** → **Empréstimo ou financiamento**. Digite o valor e a **Entrada** (com atalhos de 5%, 10% e 20%), a taxa de juros, o prazo e a primeira parcela. Escolha parcelas **Fixas** (Price: iguais todo mês) ou **Decrescentes** (SAC: mais altas no começo, menos juros no total). Se você só sabe o valor da parcela (num leasing, por exemplo), ligue **Só sei o valor da parcela**. **Incluir no patrimônio** coloca o imóvel ou o carro em Metas como bem e o que você deve como dívida. O carro já vem perdendo uns 15% do valor por ano (o imóvel, nada; dá para mudar ali mesmo), então cada check-in parte do quanto ele deve valer, e não do preço pago. A entrada não conta como gasto: ela sai das suas economias. Mudar depois o valor, os juros ou o prazo de um financiamento em andamento recalcula tudo desde a primeira parcela (as parcelas registradas com o valor antigo também são corrigidas): faça isso só para corrigir um erro; para uma nova taxa daqui em diante, use **Nova taxa de juros**, e para pagar mais, Simular ou Pagamento extra." },
      { title: "Cada parcela, como uma conta", body: "As parcelas aparecem em **Próximas cobranças** e, depois do vencimento, em **Estas contas foram pagas?** (toque em ✓ quando sair, mesmo no débito automático), contam no dinheiro já comprometido do orçamento e na previsão do fim do mês, e levam o número delas (*Financiamento do carro · 15/60*). No check-in mensal, o saldo devedor vem preenchido a partir do plano. Editar uma parcela em Gastos a mantém ligada ao plano. O progresso do financiamento (*3 de 300*), o saldo devedor e a próxima parcela seguem as parcelas que você marcou como pagas, mesmo uma paga adiantada; as parcelas de antes de você adicionar o financiamento contam como pagas." },
      { title: "Quite antes", body: "Toque num financiamento em **Compromissos** e depois em **Simular**. Teste um valor a mais por mês e um pagamento extra único num mês que você escolher: você vê a nova data de quitação, quanto antes isso é e os juros economizados, com os dois saldos num gráfico. O valor a mais por mês é somado a cada parcela: continua sendo uma parcela por mês, só que maior, registrada ou perguntada como qualquer outra. Para o pagamento extra único, escolha **Reduzir o prazo** (as parcelas continuam iguais e o financiamento termina antes) ou **Reduzir a parcela** (o fim continua o mesmo e as parcelas seguintes ficam menores). Mude o gráfico para **Para onde vai** para ver as parcelas de cada ano divididas em amortização, que abate a dívida, e juros: no começo, quase tudo juros. O próprio financiamento mostra essa divisão para a próxima parcela e o que você já pagou. **Aplicar ao financiamento** salva: o financiamento passa a mostrá-lo em **A mais por mês** (**Parar** encerra a partir da próxima parcela, e as já pagas continuam com o valor a mais), mostra a próxima parcela já com o valor a mais, e a linha do tempo de Compromissos mostra o novo valor a partir do mês em que começa. Confira antes as regras do seu banco para amortizações." },
      { title: "Pagou a mais neste mês?", body: "Quando você paga mais que a parcela, toque no financiamento em **Compromissos** e depois em **Pagamento extra**. Digite o valor e o dia, escolha **Reduzir o prazo** ou **Reduzir a parcela**, e de onde saiu o dinheiro: **O dinheiro do mês**, o padrão (também vira um gasto, e conta no orçamento do mês), ou **Economias** (fica registrado só no financiamento, sem virar gasto). A parcela normal continua como está, registrada ou perguntada como em qualquer mês, e o extra sai do saldo devedor na hora. Antes de salvar você vê quanto antes ele termina, ou a nova parcela, e os juros economizados. Cada um aparece em **Pagamentos extras** no financiamento, onde dá para removê-lo (e depois **Salvar**). Pago com o dinheiro do mês, ele entra na linha Compromissos do orçamento (previsto e pago), então nunca conta como gasto a mais. Apagar o gasto em Gastos tira o pagamento do financiamento também (e Desfazer devolve); editar o valor ou a data do gasto o atualiza." },
      { title: "Nova taxa de juros", body: "Quando o financiamento é renovado ou uma taxa variável muda, abra o financiamento e toque em **Nova taxa de juros**. Escolha a parcela a partir da qual vale e a nova taxa, e o que ela muda: **Manter o prazo** (a parcela muda para terminar quando terminaria; a maioria das renovações funciona assim) ou **Manter a parcela** (o prazo muda, como numa taxa variável com parcela fixa). Se a parcela antiga não cobrir nem os novos juros, a parcela sobe. As parcelas anteriores continuam exatamente como estavam, e as já registradas não mudam. Com parcelas decrescentes (SAC), a mesma parte da dívida é paga todo mês, então só os juros mudam. Financiamentos imobiliários canadenses são calculados com juros compostos duas vezes por ano." },
      { title: "Compromissos", body: "O quadro **Compromissos** na página de Orçamento (e no painel, enquanto houver algum) soma suas parcelas e financiamentos: quanto comprometem neste mês e a partir da próxima mudança, quanto ainda falta pagar e uma linha do tempo de quando cada um acaba. Quando um acaba, mostra o dinheiro que fica livre, com um atalho para direcioná-lo a uma meta. Toque numa compra parcelada para ver as parcelas, ou em **Cancelar o restante** depois de um estorno." },
    ],
    tips: [
      "Um gasto que você digita por conta própria conta como pago se estiver na mesma categoria e mencionar o nome ou o estabelecimento da conta. Não precisa ligar à mão.",
      "Contas ainda a pagar neste mês são descontadas do que sobra para gastar, no painel e em Planejado × real.",
      "Pause ou cancele uma assinatura em vez de excluí-la para manter o histórico. Pausadas e canceladas deixam de contar nos totais.",
      "A revisão do mês lista as assinaturas que você marcou como Talvez ou Não em Vale a pena?, com quanto custam por ano.",
    ],
  },

  goals: {
    title: "Metas, contas e patrimônio",
    summary: "Junte dinheiro para algo específico, acompanhe suas contas com um check-in mensal e veja seu patrimônio crescer.",
    intro: [
      "A página Metas tem três partes: suas **metas** (um carro, a entrada de um imóvel, uma viagem), suas **contas** (onde o dinheiro realmente está) e seu **patrimônio líquido** (tudo o que você tem menos tudo o que deve).",
      "O Gelbien nunca se conecta ao seu banco. Em vez disso, uma vez por mês você digita o saldo de cada conta, num **check-in mensal** de dois minutos. Assim metas, patrimônio e autonomia ficam corretos sem você compartilhar nenhuma senha.",
    ],
    steps: [
      { title: "Adicione suas contas", body: "Em **Contas**, toque em **Adicionar conta**: um nome, o banco ou a instituição, o tipo e o saldo atual. Os tipos são de dois grupos: o que você tem (conta corrente, poupança, investimentos, dinheiro, bens como um imóvel ou um carro, ou outro) e o que você deve (cartão de crédito, linha de crédito, empréstimo, financiamento imobiliário). Para uma dívida, digite quanto ainda deve; esse valor é descontado do seu patrimônio. Para um bem, **Perde valor a cada ano** diz quanto ele deprecia (uns 15–20% num carro, 0 num imóvel): o check-in parte dessa estimativa, e você digita por quanto ele seria vendido." },
      { title: "Faça o check-in mensal", body: "No dia do seu check-in (dia 1 por padrão; mude no quadro de Contas), um aviso lembra você. Toque em **Check-in mensal**, digite cada saldo como aparece hoje no app do banco e salve. **Adicionar lembrete ao calendário** coloca um lembrete mensal no calendário do celular ou do computador." },
      { title: "Crie uma meta", body: "Toque em **Nova meta**. Dê um nome e um ícone, o **Valor da meta** e, se houver prazo, a **Data-alvo**. Depois, diga onde está o dinheiro. **Nas minhas contas**: escolha as contas que guardam esse dinheiro, e o progresso segue os saldos delas a cada check-in. **Controlar à mão**: digite quanto já juntou e use **Adicionar valor** sempre que guardar mais. Por fim, a **Contribuição mensal** e o **Rendimento anual esperado**; os atalhos ajudam: Dinheiro parado (0%), Poupança (~3%), Investimentos (~6%)." },
      { title: "Escolha quando as contribuições entram", body: "Em **Quando as contribuições entram**, uma meta pode começar **Agora**, **Num mês** que você escolhe ou **Após uma meta**: ela espera outra meta ser alcançada e começa no mês seguinte, para você enfileirar metas (primeiro o carro, depois a viagem). **Pular meses todo ano** deixa de fora os meses em que você não consegue guardar, como dezembro por causa das festas; toque num mês para pulá-lo e toque de novo para trazê-lo de volta. Enquanto uma meta espera ou pula um mês, o que já foi guardado continua rendendo. Todas as datas da página, e o quanto estão adiantadas ou atrasadas, levam isso em conta." },
      { title: "Leia o cartão da meta", body: "O topo de cada cartão se enche com a cor da meta conforme você guarda: quanto já tem, o valor da meta e a porcentagem. Embaixo há duas coisas. Primeiro, **quando você chega lá** no ritmo atual e, se houver data-alvo, quanto antes (verde) ou com quanto atraso (âmbar). Depois, quanto entra **por mês**; quando nada entra neste mês, aparece o motivo (**aguardando** outra meta, **início** num mês futuro ou **mês de pausa**) e a cor fica listrada. Toque no cartão para mudar a meta, em **+** para adicionar dinheiro a uma meta acompanhada à mão e em **Simular** para ver de quanto por mês uma meta atrasada precisa para chegar no prazo. Uma meta alcançada vira uma única linha dourada." },
      { title: "Simule", body: "**Simular** deixa você brincar com uma meta: uma contribuição mensal maior, outro rendimento, um depósito único, outro valor ou outra data, outro início ou meses pulados, ou cortar parte dos gastos supérfluos. Ele compara o cenário com o seu plano atual (\"8 meses antes\"). **Aplicar à meta** salva; nada muda até você aplicar." },
      { title: "Confira o plano mensal", body: "O número grande do **Plano mensal** é quanto fica **Livre depois das metas** neste mês; do outro lado está a sua **Poupança planejada** (do orçamento: renda menos gasto planejado). Sem orçamento, ele usa o que você tem poupado ultimamente, a **Poupança habitual**. A barra dá a cada meta a sua cor: aponte para uma, ou toque nela no celular, para ver qual é. Se as metas precisarem de mais do que você poupa, o número grande fica vermelho, **Faltam** mostra quanto, e a parte da barra além da sua poupança fica listrada de vermelho, para você ajustar uma meta ou o orçamento. Embaixo, uma linha para cada coisa: as metas que recebem contribuição neste mês; as que começam mais tarde, esperam outra meta ou pulam o mês, em **Nada neste mês**; e quanto você tem **Poupado de fato**, em média, nos últimos meses completos, em âmbar quando está abaixo do plano." },
      { title: "Teste um financiamento antes de assumir", body: "O **Simulador de financiamento** (na página de Metas, ou **Simular** no quadro Compromissos da página de Orçamento) testa um financiamento ou empréstimo sem salvar nada: o valor, a entrada (como parte do valor, ou o que uma das suas metas já guardou), os juros, o prazo e a primeira parcela. Ele mostra cada parcela, os juros no total, quando seria quitado e o custo total; como a parcela cabe no orçamento (que parte da sua renda líquida ela levaria e, numa conta, o que seu orçamento planeja guardar, menos a parcela, mais o que ela substituiria, como o aluguel: quanto sobra para guardar por mês e se isso ainda dá para as suas metas); e quanto pagar mais por mês economizaria, com os mesmos gráficos de um financiamento. **Adicionar aos compromissos** abre o formulário já preenchido; salve ali e ele entra nos seus Compromissos. O que você digitou fica neste navegador para a próxima vez." },
      { title: "Acompanhe seu patrimônio", body: "**Patrimônio líquido** mostra seus bens, suas dívidas e o total, mês a mês, a partir do primeiro check-in. É o melhor número para ver seu progresso a longo prazo." },
    ],
    tips: [
      "Encerrou uma conta? Marque como **Encerrada / oculta**: ela passa a contar como zero e o histórico do seu patrimônio continua intacto. Excluir uma conta com saldos passados a encerra do mesmo jeito; exclua de novo depois de encerrada para apagá-la junto com o histórico.",
      "O quadro **Autonomia** e o gráfico **Projeção da reserva**, no painel, usam esses saldos.",
    ],
  },

  chat: {
    title: "Chat",
    summary: "Pergunte sobre o seu dinheiro com suas palavras, com respostas baseadas nos seus dados.",
    intro: [
      "O Chat é um assistente de IA que lê seus gastos, orçamento, pagamentos recorrentes, contas e metas antes de responder. Pergunte o que perguntaria a um amigo que entende de dinheiro: \"Quanto gastei comendo fora este mês?\", \"Onde posso cortar $200 no próximo mês?\", \"Quais assinaturas eu deveria repensar?\", \"Estou no caminho da minha meta de poupança?\"",
    ],
    steps: [
      { title: "Conecte uma IA", body: "O Chat precisa de IA. Em **Perfil → Assistente de IA**, escolha **Claude** (pago conforme o uso, com sua própria chave do console.anthropic.com, normalmente alguns centavos por pergunta) ou **Gemini (grátis)** (chave gratuita do aistudio.google.com, sem cartão). Cole a chave e toque em **Testar conexão**." },
      { title: "Pergunte", body: "Digite uma pergunta ou toque numa das sugestões para começar. As respostas aparecem enquanto são escritas; **Parar** interrompe uma resposta. Perguntas seguintes mantêm o contexto da conversa." },
      { title: "Recomece", body: "**Nova conversa** limpa a conversa. As conversas ficam guardadas só neste navegador." },
    ],
    tips: [
      "A mesma conexão de IA também lê recibos e ajuda a traduzir categorias.",
      "As chamadas vão direto do seu navegador para o provedor; sua chave nunca passa pelo servidor do Gelbien.",
      "No plano gratuito do Gemini, o Google pode usar suas perguntas, incluindo seus dados de gastos, para melhorar os produtos dele.",
      "A IA pode errar e não é aconselhamento financeiro. Confira números importantes no painel ou na página Orçamento.",
    ],
  },

  categories: {
    title: "Categorias e formas de pagamento",
    summary: "Organize os gastos do seu jeito: categorias, subcategorias, ícones, cores, ordem e formas de pagamento.",
    intro: [
      "As categorias definem como seus gastos são agrupados em todo lugar: orçamentos, gráficos e o formulário de gasto. O Gelbien começa com um conjunto sensato; deixe do seu jeito na página **Categorias** (no menu lateral no computador, ou na sua foto no canto superior direito, no celular).",
      "Um bom conjunto de categorias é pequeno o bastante para escolher em um segundo (umas 10 a 15) e combina com as decisões que você quer tomar. Use subcategorias para detalhar em vez de criar mais categorias.",
    ],
    steps: [
      { title: "Renomear, mudar cor e ícone", body: "Toque no nome de uma categoria para renomear; todos os gastos e orçamentos que a usam são atualizados junto. Toque no ícone para escolher uma cor e um ícone." },
      { title: "Subcategorias", body: "Toque na seta de uma categoria para abri-la e adicione subcategorias (Mercado → Supermercado, Padaria, Açougue). Toque numa subcategoria para renomeá-la (Enter mantém o novo nome, Esc cancela); todos os gastos e gastos recorrentes que a usam são atualizados quando você salva. ✕ remove uma." },
      { title: "Mudar a ordem", body: "Use as setas para cima e para baixo. É a ordem dos botões de categoria no formulário de gasto, então deixe as mais usadas no topo." },
      { title: "Adicionar, ocultar ou excluir", body: "**Adicionar categoria** cria uma nova. **Ocultar** tira a categoria do formulário de gasto, mas mantém o histórico. **Excluir categoria** remove, ou oculta no lugar de excluir se já houver gastos nela, para não perder o histórico." },
      { title: "Formas de pagamento", body: "À direita (abaixo, no celular) ficam os cartões e contas com que você paga. Adicione novas, renomeie (gastos passados e pagamentos recorrentes são atualizados também), toque num ícone para mudar a aparência, reordene com as setas (a primeira é a padrão para novos gastos recorrentes) ou remova com ✕." },
      { title: "Salvar", body: "As mudanças esperam na barra de baixo até você tocar em **Salvar**, ou em **Redefinir** para desfazer." },
      { title: "Traduzir", body: "Mudou o idioma do app? **Traduzir categorias** renomeia as categorias e formas de pagamento padrão para esse idioma e, com IA, também as que você criou. Você revisa cada nome antes de qualquer mudança." },
    ],
  },

  profile: {
    title: "Perfil",
    summary: "Idioma, moeda, IA, sua planilha, backups e sair.",
    intro: [
      "O Perfil guarda sua conta e suas configurações. No celular, toque na sua foto no canto superior direito e depois em **Perfil**; no computador, use a parte de baixo do menu lateral.",
    ],
    steps: [
      { title: "Conta", body: "Mostra quem está conectado, ou Demo. Na demonstração, **Entrar com o Google** passa para a sua própria conta. **Categorias** é um atalho para aquela página. **Sair** desconecta este navegador; seus dados continuam seguros na planilha." },
      { title: "Preferências", body: "**Idioma** e **Moeda** valem para o app inteiro e sincronizam com seus outros aparelhos pela planilha. **Meta mensal de poupança** é quanto você gostaria de guardar por mês; o Chat leva isso em conta quando você pede conselhos. **Avisar quando o orçamento chegar a** define quando uma categoria passa para Atenção." },
      { title: "Assistente de IA", body: "Escolha **Desligado**, **Claude** ou **Gemini (grátis)**, cole sua chave (**Obter chave** abre a página do provedor), escolha um modelo e toque em **Testar conexão**. A chave fica guardada só neste navegador; adicione em cada aparelho que usar." },
      { title: "Seus dados", body: "**Abrir no Google Sheets** abre sua planilha. **Sincronizar agora** lê a planilha de novo. **Backup (JSON)** baixa tudo e **Gastos (CSV)**, os seus gastos; **Restaurar backup** substitui todos os dados por um arquivo de backup. **Importar planilha (.xlsx)** lê gastos, categorias, orçamento, renda e assinaturas de uma pasta de trabalho no estilo Money Sheet, e deixa você **Adicionar aos atuais** ou **Substituir tudo**." },
      { title: "Cache offline", body: "Uma cópia dos seus dados fica neste navegador para o Gelbien abrir na hora. **Limpar cache** esquece essa cópia (sua planilha não é tocada) e carrega tudo de novo, útil se algo parecer desatualizado. Na demonstração, **Redefinir dados de exemplo** recomeça do zero." },
    ],
  },

  concepts: {
    title: "Conceitos",
    summary: "Os termos que aparecem no Gelbien, explicados.",
    intro: ["Um glossário rápido. Se algum número na tela deixar você em dúvida, a explicação provavelmente está aqui."],
    terms: [
      { term: "Renda líquida", body: "O que cai na sua conta depois de impostos e descontos. Orçamentos, poupança e taxa de poupança se baseiam nela." },
      { term: "Orçamento (limite de gasto)", body: "O máximo que você planeja gastar numa categoria no mês. É um plano, não um castigo: ajuste quando a vida mudar." },
      { term: "Orçamento padrão × personalizado", body: "O orçamento padrão vale para todos os meses. Um personalizado substitui o padrão só naquele mês, como dezembro com presentes ou um mês com viagem." },
      { term: "Poupança planejada", body: "Renda líquida menos o gasto planejado: o que o orçamento deixa para guardar. Se for negativa, o plano está distribuído a mais." },
      { term: "Taxa de poupança", body: "A parte da renda líquida que você não gastou: (renda − gastos) ÷ renda. Uma taxa de 20% quer dizer que você guardou 1 de cada 5 que ganhou." },
      { term: "Ritmo", body: "Onde seus gastos deveriam estar hoje se o mês seguir o plano: as contas recorrentes nos dias de vencimento, mais o resto do orçamento distribuído por igual. Acima do ritmo quer dizer que você está gastando mais rápido que isso, então deve fechar acima do orçamento se não desacelerar." },
      { term: "Compra parcelada", body: "Uma compra paga em partes mensais iguais. Cada parte conta no orçamento do seu mês, e o que falta conta como dívida no patrimônio." },
      { term: "Price e SAC", body: "Duas formas de quitar um financiamento. Price: a mesma parcela todo mês, quase só juros no começo. SAC: a mesma parte da dívida todo mês mais os juros do mês, então as parcelas começam mais altas e vão caindo, e o total de juros é menor." },
      { term: "Dentro · Atenção · Na medida · Acima", body: "O status de uma categoria: abaixo do seu nível de aviso, acima dele (85% do limite por padrão), exatamente no limite (aparece como 100% sem passar) ou acima do limite. Sem meta quer dizer que a categoria não tem orçamento." },
      { term: "Fixo × variável", body: "Custos fixos são iguais todo mês (aluguel, celular); os variáveis mudam (mercado, combustível). É nos variáveis que as escolhas do dia a dia fazem diferença." },
      { term: "Essencial · Importante · Supérfluo", body: "O quanto você precisa de um gasto. Essencial: você pagaria de qualquer jeito. Importante: vale a pena, mas dá para escolher. Supérfluo: seria bom ter, e é o primeiro lugar para olhar quando quiser poupar mais." },
      { term: "Conta × assinatura", body: "As duas se repetem. Contas são obrigações (aluguel, luz, seguro); assinaturas são serviços que você escolheu (streaming, apps, academia) e normalmente pode cancelar. Só assinaturas têm teste grátis e a pergunta Vale a pena?." },
      { term: "Contas a pagar", body: "Cobranças recorrentes que vencem ainda neste mês e não têm gasto registrado. O Gelbien já as conta como gastas quando mostra quanto sobra." },
      { term: "Check-in mensal", body: "Uma vez por mês você digita o saldo de cada conta. É assim que o Gelbien conhece seu patrimônio e o progresso das metas sem se conectar ao seu banco." },
      { term: "Patrimônio líquido", body: "Tudo o que você tem (contas, investimentos, dinheiro) menos tudo o que você deve (cartões, empréstimos)." },
      { term: "Autonomia", body: "Por quantos meses sua reserva cobriria seu orçamento, mais 10% para o que o plano não prevê, se a sua renda parasse (sem orçamento, a média dos últimos três meses completos). Um plano é mais estável que os meses reais, que oscilam com gastos pontuais. É a medida de uma reserva de emergência, em que de três a seis meses é o conselho comum. Conta o dinheiro com que dá para viver de fato (contas, dinheiro e investimentos, menos cartões e linhas de crédito), não um imóvel, um empréstimo ou um financiamento, no fim do mês que você está vendo." },
      { term: "Rendimento anual esperado", body: "Quanto o dinheiro de uma meta cresce sozinho por ano: cerca de 0% parado, alguns por cento numa conta remunerada, mais (com altos e baixos) quando investido." },
      { term: "Compra dividida", body: "Um pagamento repartido entre categorias, para cada parte contar no orçamento certo." },
      { term: "Reembolso", body: "Dinheiro de volta de uma compra. Fica registrado como um gasto negativo e diminui o gasto daquela categoria." },
      { term: "Entrada", body: "Dinheiro que entrou fora da sua renda (um presente, um bico, algo vendido). É um extra do mês dela: cobre as categorias que passaram do limite, a maior primeiro, e o resto fica guardado. Nunca conta como gasto, e seus limites não mudam." },
    ],
  },

  faq: {
    title: "Perguntas",
    summary: "Privacidade, sua planilha, aparelhos, custos e mais.",
    intro: [],
    faq: [
      { q: "Onde ficam meus dados, e quem pode vê-los?", a: "Numa planilha do Google no seu próprio Google Drive. O Gelbien só consegue abrir os arquivos que ele criou, não o resto do seu Drive. Ninguém mais vê seus dados a menos que você compartilhe a planilha. A demonstração guarda os dados de exemplo só no seu navegador." },
      { q: "Posso editar a planilha diretamente?", a: "Pode. O Gelbien lê a planilha de novo depois de cada mudança e sempre que você sincroniza: pelo ícone de nuvem no topo, no computador, ou, no celular, pela sua foto no canto superior direito e depois Sincronizar agora. Mude os valores à vontade, mas não renomeie nem apague as abas, a linha de cabeçalho ou a coluna de id, senão o Gelbien não reconhece o formato." },
      { q: "Preciso conectar meu banco?", a: "Não, e o Gelbien nunca vai pedir: ele não aceita credenciais de banco. Você registra os gastos (ou usa recibos), e os saldos vêm do seu check-in mensal." },
      { q: "Tem algum custo?", a: "O Gelbien não exige nenhum serviço pago. A IA é opcional: o Gemini tem um plano gratuito, e o Claude cobra alguns centavos por uso na sua própria chave." },
      { q: "Posso usar no celular e no computador?", a: "Pode. Entre com a mesma conta do Google nos dois e seus dados ficam sincronizados pela planilha. Se algo que você acabou de adicionar não aparecer no outro aparelho, sincronize (ícone de nuvem no topo, ou sua foto → Sincronizar agora, no celular). Sua chave de IA é por navegador, então adicione em cada aparelho." },
      { q: "Algo não foi salvo. Perdi minhas mudanças?", a: "Não. O Gelbien explica o motivo (sem conexão, armazenamento do Google cheio, Google ocupado) e guarda o que você digitou para tentar de novo daqui a pouco." },
      { q: "Algo parece errado ou desatualizado.", a: "Sincronize primeiro (ícone de nuvem no topo, ou sua foto → Sincronizar agora, no celular). Se não resolver, Perfil → Limpar cache carrega tudo de novo da sua planilha. A planilha em si nunca é tocada." },
      { q: "Como recomeço a demonstração, ou saio dela?", a: "Perfil → Redefinir dados de exemplo recomeça do zero. Para usar seus próprios dados, toque em Entrar com o Google, no Perfil." },
      { q: "Como vejo o tour de boas-vindas de novo?", a: "No topo deste guia, toque em Rever o tour de boas-vindas." },
      { q: "Como apago meus dados?", a: "Seus dados são a planilha no seu Drive: apague-a lá (e esvazie a lixeira) e depois saia. Para tirar também o acesso do Gelbien, vá em Conta do Google → Segurança → Apps e serviços de terceiros." },
    ],
  },
};

export default pt;
