---
title: Apagar conta
description: Como apagar sua conta do Fambrella por esta página, pelo app ou por e-mail, o que é apagado e o que fica guardado.
updated: 2026-12-30
controllerMissing: [Nome do desenvolvedor a ser incluído]
addressMissing: [Endereço completo a ser incluído]
---

Você pode apagar sua conta nesta página ou no app. Esta página é sobre o app **Fambrella** no Google Play. Desenvolvedor: {{controller}}.

{{#billing}}
> Se você tem uma assinatura, cancele-a antes na [página de assinaturas do Google Play](https://play.google.com/store/account/subscriptions). Apagar a conta não cancela a assinatura.

{{/billing}}
## Por esta página {#web}

Você não precisa ter o app instalado. Digite o e-mail da sua conta para receber um código de seis dígitos. Quando você digitar o código e confirmar, sua conta será apagada.

{{form}}

## Pelo app {#app}

1. No Fambrella, abra a aba **Menu** e entre em **Ajustes**.
2. Toque em **Privacidade e meus dados** e depois em **Apagar minha conta**.
3. Leia o que será apagado e confirme.

Se quiser guardar seus dados, toque antes em **Baixar meus dados**, na tela **Privacidade e meus dados**.

Se você é admin principal e há outras pessoas na família, o app pergunta antes o que deve acontecer com o grupo. Você pode passar a administração para outro membro adulto ou apagar o grupo da família.

## Por e-mail {#email}

Se nenhuma das duas opções funcionar, escreva “Apagar minha conta” para {{email}} usando o e-mail da sua conta. Por esse mesmo endereço, confirmamos que foi você quem escreveu. Apagamos sua conta em no máximo 30 dias e avisamos você. Se você é admin principal de uma família, diga também para quem quer passar a administração ou se o grupo da família deve ser apagado.

## O que é apagado {#deleted}

Sua conta e os dados abaixo são apagados na hora ou, se você tiver um SOS em andamento, assim que ele terminar:

- Seu e-mail, nome, telefone e foto
- Sua localização, seu histórico de localização e seus ajustes de compartilhamento
{{#health}}
- Seus remédios, os registros de doses, sua ficha médica e seus registros de humor
{{/health}}
- Suas mensagens de texto e de voz
- Seus registros de SOS, sirene, “Tudo bem?”, temporizador de segurança e trajetos
- Seus contatos de emergência, os registros sobre o estado do seu celular e a lista de aparelhos conectados à sua conta

## O que fica guardado {#kept}

| O quê | Por quê | Por quanto tempo |
|---|---|---|
| **Backups do banco de dados**; não existe backup das fotos nem das mensagens de voz | Para recuperar o sistema depois de uma falha | No máximo 30 dias, depois são apagados automaticamente |
| **Registro da exclusão:** só o momento e números aleatórios, sem seu nome | Para que um backup restaurado não traga sua conta de volta | 35 dias |
| **Registros técnicos:** endereço IP, endereço web solicitado e tipo de aparelho | Para manter a segurança e encontrar falhas | No máximo 30 dias |
| **E-mails que já enviamos**, junto com seu endereço de e-mail | Para podermos ver se chegaram | 30 dias |
| **Itens em comum:** lugares, compromissos do calendário e itens de lista que você adicionou para a família{{#health}}, e os remédios que você cadastrou para outra pessoa{{/health}} | Porque sua família continua usando | Até sua família apagar, sem o seu nome |
| **Sua saída da família**, com seu nome | Para sua família saber com quem não pode mais contar | 7 dias |
| **Seu nome ou seu telefone nos dados de outras pessoas:** nas mensagens e em outros dados que elas escreveram e nas notificações e nos registros de SOS sobre elas | Porque esses dados são de outras pessoas | Notificações e registros de SOS por 90 dias, o restante até ser apagado |
| **Notificações a caminho do celular de outra pessoa**, por exemplo, o aviso de que um SOS terminou | Para que ninguém reaja a uma emergência que já terminou | No máximo 5 dias |
| **Denúncias:** as que você nos enviou e as que recebemos sobre você, suas mensagens ou suas fotos, sem o seu nome, mas com o texto, a foto ou a gravação que foi denunciada | Para investigar abusos | Até 90 dias depois do fim da análise; ao todo, no máximo um ano |
{{#billing}}
| **Registro da assinatura:** o código de licença que geramos a partir do seu e-mail, sem revelar o endereço, as datas da assinatura e o número da compra | Para reconhecer sua assinatura se você voltar com o mesmo e-mail e para que os dias grátis não comecem outra vez | Até 12 meses depois do fim dos dias grátis ou do período pago; o Google Play e a RevenueCat guardam os dados da compra segundo as próprias regras |
{{/billing}}

## Apagar só alguns dados {#part}

Para isso, você não precisa encerrar a conta. No app, dá para apagar mensagens, {{#health}}remédios, ficha médica, registros de humor, {{/health}}lugares e contatos de emergência.{{#health}} Se você retirar o consentimento para os dados de saúde, todos os seus registros de saúde são apagados, inclusive as doses passadas.{{/health}} Para apagar o histórico de localização{{#health}}, as doses passadas{{/health}} ou qualquer outro dado, escreva para {{email}} usando o e-mail da sua conta. Ela continua ativa.
