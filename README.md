# Salão da Mari - Admin com funcionárias

Versão atualizada com:

- Cadastro de funcionárias direto pelo painel admin.
- Criação de login no Firebase Authentication sem deslogar a Mari/admin.
- Salvamento automático da funcionária nas coleções `profissionais` e `barbeiros`.
- Nome da funcionária aparecendo no agendamento do site principal e da área da cliente.
- Nome da funcionária aparecendo na seção de profissionais do site principal.
- Funcionárias com acesso apenas à Área da Profissional, sem acesso ao Painel Admin.
- Login persistente para cliente, profissional e admin até clicar em **Sair**.

## Como usar

1. Abra `painel-admin.html` com a conta admin da Mari.
2. Vá na aba **Funcionárias**.
3. Preencha nome, e-mail e senha inicial.
4. Configure horários e dias de atendimento.
5. Clique em **Criar funcionária**.

A senha é usada apenas para criar o login no Firebase Authentication. Ela não é salva no Firestore.

## Coleções usadas

- `agendamentos`
- `profissionais`
- `barbeiros`
- `usuarios`
- `admins` opcionalmente para liberar admin

## Admin único

O formulário de funcionárias sempre cria profissionais com:

```js
admin: false
tipo: "profissional"
role: "profissional"
```

Assim as funcionárias não entram no painel admin.
